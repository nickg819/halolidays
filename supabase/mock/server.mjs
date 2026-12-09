// In-memory mock of the Supabase endpoints in blueprint section 3.
// Host auth: 'Bearer test-host' is a host, 'Bearer test-guest' is a non-host.
// Test hooks (no apikey needed):
//   POST /__reset                         clears state
//   POST /__fail  {"status":500,"count":1} next N non-hook requests fail with that status
//   POST /__seed  {"rsvps":[...],"dishes":[...]} inserts rows; a `token` field is hashed

import http from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const HOST_USER_ID = '00000000-0000-4000-8000-000000000001';
const GUEST_USER_ID = '00000000-0000-4000-8000-000000000002';
const REFRESH_TOKEN = 'test-refresh';

/** @type {Record<string, string>} */
const USERS = { 'test-host': HOST_USER_ID, 'test-guest': GUEST_USER_ID };

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'apikey, authorization, content-type, prefer, x-client-info',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'Access-Control-Expose-Headers': 'content-range',
  'Access-Control-Max-Age': '600',
};

/**
 * @typedef {{ id: string, year: number, name: string, answer: string, party_size: number,
 *   note: string, edit_token_hash: string, created_at: string, updated_at: string }} RsvpRow
 * @typedef {{ id: string, year: number, name: string, dish: string,
 *   edit_token_hash: string, created_at: string, updated_at: string }} DishRow
 * @typedef {Record<string, unknown>} Row
 */

const RSVP_COLS = ['id', 'year', 'name', 'answer', 'party_size', 'note', 'created_at', 'updated_at'];
const DISH_COLS = ['id', 'year', 'name', 'dish', 'created_at', 'updated_at'];
const HOST_COLS = ['user_id'];

/** @type {Record<string, string[]>} */
const RPC_PARAMS = {
  submit_rsvp: ['p_year', 'p_name', 'p_answer', 'p_party_size', 'p_note', 'p_token'],
  get_my_rsvp: ['p_year', 'p_token'],
  list_dishes: ['p_year'],
  add_dish: ['p_id', 'p_year', 'p_name', 'p_dish', 'p_token'],
  update_dish: ['p_id', 'p_dish', 'p_token'],
  remove_dish: ['p_id', 'p_token'],
};

/** In-memory state. */
const state = {
  /** @type {RsvpRow[]} */
  rsvps: [],
  /** @type {DishRow[]} */
  dishes: [],
  fail: { status: 0, count: 0 },
  lastMs: 0,
};

function reset() {
  state.rsvps = [];
  state.dishes = [];
  state.fail = { status: 0, count: 0 };
}

/** Strictly increasing timestamp in Postgres timestamptz JSON style. */
function now() {
  const ms = Math.max(Date.now(), state.lastMs + 1);
  state.lastMs = ms;
  return new Date(ms).toISOString().replace('Z', '+00:00');
}

/** @param {string} token */
function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

/** Error that becomes an HTTP response. */
class HttpError extends Error {
  /**
   * @param {number} status
   * @param {unknown} body
   */
  constructor(status, body) {
    super(`HTTP ${status}`);
    this.status = status;
    this.body = body;
  }
}

/**
 * PostgREST-style error.
 * @param {number} status
 * @param {string} code
 * @param {string} message
 * @param {string | null} [details]
 * @param {string | null} [hint]
 */
function pgError(status, code, message, details = null, hint = null) {
  return new HttpError(status, { code, details, hint, message });
}

/** @param {string} code */
function raise(code) {
  return pgError(400, 'P0001', code);
}

function jwtError() {
  return new HttpError(401, { code: 'PGRST301', details: null, hint: null, message: 'JWT expired or invalid' });
}

// Postgres casts ---------------------------------------------------------------

/**
 * Cast a JSON value to int the way PostgREST passes it to Postgres.
 * @param {unknown} v
 * @returns {number | null}
 */
function toInt(v) {
  if (v === null || v === undefined) return null;
  const s = typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : null;
  if (s === null || !/^[+-]?\d+$/.test(s)) {
    throw pgError(400, '22P02', `invalid input syntax for type integer: "${typeof v === 'string' ? v : JSON.stringify(v)}"`);
  }
  const n = Number(s);
  if (n > 2147483647 || n < -2147483648) {
    throw pgError(400, '22003', `value "${s}" is out of range for type integer`);
  }
  return n;
}

/**
 * @param {unknown} v
 * @returns {string | null}
 */
function toText(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return JSON.stringify(v);
}

/**
 * @param {unknown} v
 * @returns {string | null}
 */
function toUuid(v) {
  if (v === null || v === undefined) return null;
  const s = toText(v) ?? '';
  if (!UUID_RE.test(s)) throw pgError(400, '22P02', `invalid input syntax for type uuid: "${s}"`);
  return s.toLowerCase();
}

/**
 * Postgres btrim(): strips spaces only, like the SQL functions.
 * @param {string} s
 */
function btrim(s) {
  return s.replace(/^ +| +$/g, '');
}

/**
 * Postgres char_length(): counts code points.
 * @param {string} s
 */
function charLength(s) {
  return [...s].length;
}

/**
 * Trim text and check its length, or raise `code`.
 * @param {string | null} v
 * @param {number} min
 * @param {number} max
 * @param {string} code
 * @returns {string}
 */
function trimmed(v, min, max, code) {
  if (v === null) throw raise(code);
  const t = btrim(v);
  const len = charLength(t);
  if (len < min || len > max) throw raise(code);
  return t;
}

/** @param {number | null} year */
function checkYear(year) {
  if (year === null || year < 2026 || year > 2100) throw raise('invalid_year');
  return year;
}

/** @param {string | null} token */
function checkToken(token) {
  if (token === null || !TOKEN_RE.test(token)) throw raise('invalid_token');
  return hashToken(token);
}

/**
 * @template {Row} T
 * @param {T} row
 * @param {string[]} cols
 * @returns {Row}
 */
function pick(row, cols) {
  /** @type {Row} */
  const out = {};
  for (const c of cols) out[c] = row[c];
  return out;
}

/** @param {RsvpRow} r */
const rsvpPublic = (r) => pick(r, RSVP_COLS);
/** @param {DishRow} d */
const dishPublic = (d) => pick(d, DISH_COLS);

// RPC ----------------------------------------------------------------------------

/**
 * @param {string} fn
 * @param {Record<string, unknown>} p
 * @returns {unknown}
 */
function callRpc(fn, p) {
  switch (fn) {
    case 'submit_rsvp': {
      const year = checkYear(toInt(p.p_year));
      const name = trimmed(toText(p.p_name), 1, 80, 'invalid_name');
      const answer = toText(p.p_answer);
      if (answer === null || !['going', 'maybe', 'cant'].includes(answer)) throw raise('invalid_answer');
      let party = toInt(p.p_party_size);
      if (answer === 'cant') party = 0;
      else if (party === null || party < 1 || party > 20) throw raise('invalid_party_size');
      const note = trimmed(toText(p.p_note) ?? '', 0, 300, 'invalid_note');
      const hash = checkToken(toText(p.p_token));
      const ts = now();
      let row = state.rsvps.find((r) => r.year === year && r.edit_token_hash === hash);
      if (row) {
        Object.assign(row, { name, answer, party_size: party, note, updated_at: ts });
      } else {
        row = { id: randomUUID(), year, name, answer, party_size: party, note, edit_token_hash: hash, created_at: ts, updated_at: ts };
        state.rsvps.push(row);
      }
      return rsvpPublic(row);
    }
    case 'get_my_rsvp': {
      const year = checkYear(toInt(p.p_year));
      const hash = checkToken(toText(p.p_token));
      const row = state.rsvps.find((r) => r.year === year && r.edit_token_hash === hash);
      return row ? rsvpPublic(row) : null;
    }
    case 'list_dishes': {
      const year = checkYear(toInt(p.p_year));
      return sortRows(state.dishes.filter((d) => d.year === year), 'created_at', 'asc').map(dishPublic);
    }
    case 'add_dish': {
      const id = toUuid(p.p_id);
      const year = checkYear(toInt(p.p_year));
      const name = trimmed(toText(p.p_name), 1, 40, 'invalid_name');
      const dish = trimmed(toText(p.p_dish), 1, 80, 'invalid_dish');
      const hash = checkToken(toText(p.p_token));
      if (id === null) throw pgError(400, '23502', 'null value in column "id" of relation "dishes" violates not-null constraint');
      let row = state.dishes.find((d) => d.id === id);
      if (!row) {
        const ts = now();
        row = { id, year, name, dish, edit_token_hash: hash, created_at: ts, updated_at: ts };
        state.dishes.push(row);
      }
      if (row.edit_token_hash !== hash) throw raise('not_found');
      return dishPublic(row);
    }
    case 'update_dish': {
      const id = toUuid(p.p_id);
      const dish = trimmed(toText(p.p_dish), 1, 80, 'invalid_dish');
      const hash = checkToken(toText(p.p_token));
      const row = state.dishes.find((d) => d.id === id && d.edit_token_hash === hash);
      if (!row) throw raise('not_found');
      row.dish = dish;
      row.updated_at = now();
      return dishPublic(row);
    }
    case 'remove_dish': {
      const id = toUuid(p.p_id);
      const hash = checkToken(toText(p.p_token));
      const i = state.dishes.findIndex((d) => d.id === id && d.edit_token_hash === hash);
      if (i < 0) throw raise('not_found');
      state.dishes.splice(i, 1);
      return { removed: true };
    }
    default:
      throw notFoundFn(fn, Object.keys(p));
  }
}

/**
 * @param {string} fn
 * @param {string[]} keys
 */
function notFoundFn(fn, keys) {
  return pgError(
    404,
    'PGRST202',
    `Could not find the function public.${fn}(${[...keys].sort().join(', ')}) in the schema cache`,
    'Searched for the function public.' + fn + ' with parameter names, but no matches were found in the schema cache.',
    null,
  );
}

// Host tables ------------------------------------------------------------------

/**
 * @template {Row} T
 * @param {T[]} rows
 * @param {string} col
 * @param {'asc' | 'desc'} dir
 * @returns {T[]}
 */
function sortRows(rows, col, dir) {
  const sorted = [...rows].sort((a, b) => {
    const x = /** @type {any} */ (a[col]);
    const y = /** @type {any} */ (b[col]);
    return x < y ? -1 : x > y ? 1 : 0;
  });
  return dir === 'desc' ? sorted.reverse() : sorted;
}

/**
 * Parse PostgREST query params: eq filters, select, order.
 * @param {URLSearchParams} q
 * @param {string[]} cols Readable columns.
 * @param {Record<string, (v: string) => unknown>} casts
 */
function parseQuery(q, cols, casts) {
  /** @type {[string, unknown][]} */
  const filters = [];
  let select = cols;
  /** @type {[string, 'asc' | 'desc'] | null} */
  let order = null;
  for (const [key, value] of q) {
    if (key === 'select') {
      const want = value.split(',').map((s) => s.trim()).filter(Boolean);
      if (want.length === 1 && want[0] === '*') continue;
      for (const c of want) {
        if (!cols.includes(c)) throw unknownColumn(c);
      }
      select = want;
    } else if (key === 'order') {
      const [col, dir = 'asc'] = value.split('.');
      if (!cols.includes(col)) throw unknownColumn(col);
      if (dir !== 'asc' && dir !== 'desc') {
        throw pgError(400, 'PGRST100', `"failed to parse order (${value})" (line 1, column ${col.length + 2})`, `unexpected "${dir}"`);
      }
      order = [col, dir];
    } else {
      if (!cols.includes(key)) throw unknownColumn(key);
      const m = /^eq\.(.*)$/s.exec(value);
      if (!m) {
        throw pgError(400, 'PGRST100', `"failed to parse filter (${value})" (line 1, column 1)`, 'mock supports eq filters only');
      }
      filters.push([key, casts[key] ? casts[key](m[1]) : m[1]]);
    }
  }
  return { filters, select, order };
}

/** @param {string} c */
function unknownColumn(c) {
  return pgError(400, '42703', `column ${c} does not exist`);
}

/** @param {string} v */
function castUuid(v) {
  return toUuid(v);
}

/** @param {string} v */
function castInt(v) {
  return toInt(v);
}

const TABLES = {
  rsvps: { cols: RSVP_COLS, casts: { id: castUuid, year: castInt, party_size: castInt } },
  dishes: { cols: DISH_COLS, casts: { id: castUuid, year: castInt } },
  hosts: { cols: HOST_COLS, casts: { user_id: castUuid } },
};

/**
 * @param {string} method
 * @param {string} table
 * @param {URLSearchParams} q
 * @param {string | null} userId
 * @param {string} prefer
 * @param {unknown} body
 * @returns {{ status: number, body?: unknown }}
 */
function handleTable(method, table, q, userId, prefer, body) {
  if (!Object.hasOwn(TABLES, table)) {
    throw pgError(404, 'PGRST205', `Could not find the table 'public.${table}' in the schema cache`);
  }
  if (!userId) throw jwtError();
  const spec = TABLES[/** @type {keyof typeof TABLES} */ (table)];
  const { filters, select, order } = parseQuery(q, spec.cols, spec.casts);
  const isHost = userId === HOST_USER_ID;

  /** @type {Row[]} */
  let source;
  if (table === 'hosts') source = isHost ? [{ user_id: HOST_USER_ID }] : [];
  else if (!isHost) source = []; // RLS hides everything from non-hosts
  else source = table === 'rsvps' ? state.rsvps : state.dishes;

  /** @param {Row} r */
  const matches = (r) => filters.every(([c, v]) => r[c] === v);
  const representation = /return=representation/.test(prefer);

  if (method === 'GET' || method === 'HEAD') {
    let rows = source.filter(matches);
    if (order) rows = sortRows(rows, order[0], order[1]);
    return { status: 200, body: rows.map((r) => pick(r, select)) };
  }

  if (table === 'hosts' || (method !== 'PATCH' && method !== 'DELETE')) {
    throw pgError(403, '42501', `permission denied for table ${table}`);
  }
  if (table === 'rsvps' && method === 'PATCH') {
    throw pgError(403, '42501', 'permission denied for table rsvps');
  }
  if (filters.length === 0) {
    throw pgError(400, '21000', `${method === 'PATCH' ? 'UPDATE' : 'DELETE'} requires a WHERE clause`);
  }

  if (method === 'DELETE') {
    const hit = source.filter(matches);
    if (isHost) {
      if (table === 'rsvps') state.rsvps = state.rsvps.filter((r) => !hit.includes(r));
      else state.dishes = state.dishes.filter((d) => !hit.includes(d));
    }
    return representation ? { status: 200, body: hit.map((r) => pick(r, select)) } : { status: 204 };
  }

  // PATCH dishes: column grant is (dish, name); check constraints apply, no trimming.
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw pgError(400, 'PGRST102', 'Empty or invalid json');
  }
  const patch = /** @type {Record<string, unknown>} */ (body);
  for (const k of Object.keys(patch)) {
    if (!DISH_COLS.includes(k) && k !== 'edit_token_hash') throw pgError(400, 'PGRST204', `Could not find the '${k}' column of 'dishes' in the schema cache`);
    if (k !== 'dish' && k !== 'name') throw pgError(403, '42501', 'permission denied for table dishes');
  }
  /** @type {Record<string, string>} */
  const values = {};
  for (const [k, max] of /** @type {const} */ ([['name', 40], ['dish', 80]])) {
    if (!(k in patch)) continue;
    const v = toText(patch[k]);
    if (v === null) throw pgError(400, '23502', `null value in column "${k}" of relation "dishes" violates not-null constraint`);
    const len = charLength(btrim(v));
    if (len < 1 || len > max) {
      throw pgError(400, '23514', `new row for relation "dishes" violates check constraint "dishes_${k}_check"`);
    }
    values[k] = v;
  }
  const hit = /** @type {DishRow[]} */ (source.filter(matches));
  for (const row of hit) Object.assign(row, values);
  return representation ? { status: 200, body: hit.map((r) => pick(r, select)) } : { status: 204 };
}

// Auth -------------------------------------------------------------------------

/**
 * @param {string} method
 * @param {string} path
 * @param {URLSearchParams} q
 * @param {unknown} body
 * @param {string | null} bearer
 * @returns {{ status: number, body?: unknown }}
 */
function handleAuth(method, path, q, body, bearer) {
  if (method !== 'POST') return { status: 404, body: { code: 404, error_code: 'not_found', msg: 'Not found' } };
  if (path === '/auth/v1/otp') return { status: 200, body: {} };
  if (path === '/auth/v1/token') {
    const b = /** @type {Record<string, unknown> | null} */ (body && typeof body === 'object' ? body : null);
    if (q.get('grant_type') === 'refresh_token' && b && b.refresh_token === REFRESH_TOKEN) {
      return {
        status: 200,
        body: { access_token: 'test-host', refresh_token: REFRESH_TOKEN, expires_in: 3600, token_type: 'bearer' },
      };
    }
    return {
      status: 400,
      body: { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' },
    };
  }
  if (path === '/auth/v1/logout') {
    if (!bearer) return { status: 401, body: { code: 401, error_code: 'no_authorization', msg: 'This endpoint requires a Bearer token' } };
    return { status: 204 };
  }
  return { status: 404, body: { code: 404, error_code: 'not_found', msg: 'Not found' } };
}

// Test hooks ---------------------------------------------------------------------

/**
 * @param {string} path
 * @param {unknown} body
 * @returns {{ status: number, body?: unknown }}
 */
function handleHook(path, body) {
  const b = /** @type {Record<string, any>} */ (body && typeof body === 'object' ? body : {});
  if (path === '/__reset') {
    reset();
    return { status: 204 };
  }
  if (path === '/__fail') {
    state.fail = { status: Number(b.status) || 500, count: Number(b.count ?? 1) || 0 };
    return { status: 200, body: state.fail };
  }
  if (path === '/__seed') {
    const rsvps = Array.isArray(b.rsvps) ? b.rsvps : [];
    const dishes = Array.isArray(b.dishes) ? b.dishes : [];
    for (const r of rsvps) {
      const ts = now();
      const answer = String(r.answer ?? 'going');
      state.rsvps.push({
        id: String(r.id ?? randomUUID()).toLowerCase(),
        year: Number(r.year ?? 2026),
        name: String(r.name ?? 'Guest'),
        answer,
        party_size: Number(r.party_size ?? (answer === 'cant' ? 0 : 1)),
        note: String(r.note ?? ''),
        edit_token_hash: r.token ? hashToken(String(r.token)) : String(r.edit_token_hash ?? hashToken(randomUUID())),
        created_at: String(r.created_at ?? ts),
        updated_at: String(r.updated_at ?? r.created_at ?? ts),
      });
    }
    for (const d of dishes) {
      const ts = now();
      state.dishes.push({
        id: String(d.id ?? randomUUID()).toLowerCase(),
        year: Number(d.year ?? 2026),
        name: String(d.name ?? 'Guest'),
        dish: String(d.dish ?? 'Dish'),
        edit_token_hash: d.token ? hashToken(String(d.token)) : String(d.edit_token_hash ?? hashToken(randomUUID())),
        created_at: String(d.created_at ?? ts),
        updated_at: String(d.updated_at ?? d.created_at ?? ts),
      });
    }
    return { status: 200, body: { rsvps: rsvps.length, dishes: dishes.length } };
  }
  return { status: 404, body: { message: 'unknown test hook' } };
}

// HTTP -------------------------------------------------------------------------

/**
 * @param {http.IncomingMessage} req
 * @returns {Promise<string>}
 */
function readBody(req) {
  return new Promise((resolve, reject) => {
    /** @type {Buffer[]} */
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/**
 * @param {string} raw
 * @returns {unknown}
 */
function parseJson(raw) {
  if (raw.trim() === '') return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    throw pgError(400, 'PGRST102', 'Empty or invalid json');
  }
}

/**
 * @param {http.ServerResponse} res
 * @param {number} status
 * @param {unknown} [body]
 */
function send(res, status, body) {
  /** @type {Record<string, string>} */
  const headers = { ...CORS };
  let payload = '';
  if (status !== 204 && body !== undefined) {
    headers['Content-Type'] = 'application/json; charset=utf-8';
    payload = JSON.stringify(body);
  }
  res.writeHead(status, headers);
  res.end(payload);
}

/**
 * @param {http.IncomingMessage} req
 * @param {http.ServerResponse} res
 */
async function handle(req, res) {
  const method = (req.method ?? 'GET').toUpperCase();
  const url = new URL(req.url ?? '/', 'http://localhost');
  const path = url.pathname.replace(/\/+$/, '') || '/';

  if (method === 'OPTIONS') return send(res, 204);

  const raw = await readBody(req);

  if (path.startsWith('/__')) {
    const out = handleHook(path, method === 'POST' ? safeJson(raw) : undefined);
    return send(res, out.status, out.body);
  }

  if (state.fail.count > 0) {
    state.fail.count -= 1;
    return send(res, state.fail.status, { message: 'mock failure' });
  }

  if (!req.headers.apikey) {
    return send(res, 401, {
      message: 'No API key found in request',
      hint: 'No `apikey` request header or url param was found.',
    });
  }

  const auth = String(req.headers.authorization ?? '');
  const m = /^Bearer\s+(.+)$/i.exec(auth);
  const bearer = m ? m[1].trim() : null;

  if (path.startsWith('/auth/v1/')) {
    const out = handleAuth(method, path, url.searchParams, safeJson(raw), bearer);
    return send(res, out.status, out.body);
  }

  const rpc = /^\/rest\/v1\/rpc\/([^/]+)$/.exec(path);
  if (rpc) {
    const fn = rpc[1];
    // A bearer equal to the apikey (supabase-js style) counts as anon.
    if (bearer !== null && bearer !== req.headers.apikey && !Object.hasOwn(USERS, bearer)) throw jwtError();
    if (method !== 'POST') throw pgError(405, 'PGRST101', 'Cannot use the GET method on RPC');
    const body = parseJson(raw) ?? {};
    if (body === null || typeof body !== 'object' || Array.isArray(body)) {
      throw pgError(400, 'PGRST102', 'Empty or invalid json');
    }
    const params = /** @type {Record<string, unknown>} */ (body);
    const want = RPC_PARAMS[fn];
    const keys = Object.keys(params);
    if (!want || keys.length !== want.length || !keys.every((k) => want.includes(k))) {
      throw notFoundFn(fn, keys);
    }
    return send(res, 200, callRpc(fn, params));
  }

  const table = /^\/rest\/v1\/([^/]+)$/.exec(path);
  if (table) {
    const userId = bearer !== null && Object.hasOwn(USERS, bearer) ? USERS[bearer] : null;
    const body = method === 'PATCH' ? parseJson(raw) : undefined;
    const out = handleTable(method, table[1], url.searchParams, userId, String(req.headers.prefer ?? ''), body);
    return send(res, out.status, out.body);
  }

  return send(res, 404, { message: 'no Route matched with those values' });
}

/**
 * Parse JSON, returning undefined instead of throwing.
 * @param {string} raw
 * @returns {unknown}
 */
function safeJson(raw) {
  try {
    return raw.trim() === '' ? undefined : JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/**
 * Start the mock server.
 * @param {number} [port=54329]
 * @returns {Promise<import('node:http').Server>}
 */
export async function start(port = 54329) {
  reset();
  const server = http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      if (err instanceof HttpError) return send(res, err.status, err.body);
      console.error(err);
      send(res, 500, { message: 'mock internal error' });
    });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve(undefined);
    });
  });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.MOCK_PORT) || 54329;
  start(port)
    .then(() => console.log(`mock api listening on http://127.0.0.1:${port}`))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
