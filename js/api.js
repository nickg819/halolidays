// Thin fetch wrapper for Supabase REST (guest RPC and host tables).

import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

/** @typedef {'field' | 'not_found' | 'network' | 'auth' | 'permission' | 'config'} ApiErrorKind */

export class ApiError extends Error {
  /**
   * @param {ApiErrorKind} kind
   * @param {string} code Error code, e.g. 'invalid_name', 'invalid_input', 'not_found', 'network', 'permission', 'config_error'.
   */
  constructor(kind, code) {
    super(code);
    this.name = 'ApiError';
    /** @type {ApiErrorKind} */
    this.kind = kind;
    /** @type {string} */
    this.code = code;
  }
}

const LOCAL_URL = 'http://localhost:54329';
const LOCAL_KEY = 'local-test-key';

/** @type {{ url: string, key: string } | null} */
let override = null;

/**
 * Override the base URL and key (tests and the local mock).
 * @param {string} url
 * @param {string} key
 * @returns {void}
 */
export function setBase(url, key) {
  override = { url: url.replace(/\/+$/, ''), key };
}

/**
 * Base URL and key: the setBase() override, the local stack on localhost, else config.
 * @returns {{url: string, key: string}}
 */
export function getBase() {
  if (override) return override;
  const host = typeof location === 'undefined' ? '' : location.hostname;
  if (host === 'localhost' || host === '127.0.0.1') return { url: LOCAL_URL, key: LOCAL_KEY };
  return { url: SUPABASE_URL.replace(/\/+$/, ''), key: SUPABASE_KEY };
}

/**
 * Read a response body as JSON, or null when empty or not JSON.
 * @param {Response} res
 * @returns {Promise<any>}
 */
async function readJson(res) {
  let text;
  try {
    text = await res.text();
  } catch {
    return null;
  }
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Map a failed response to an ApiError.
 * @param {Response} res
 * @param {boolean} isHost
 * @returns {Promise<ApiError>}
 */
async function toError(res, isHost) {
  const status = res.status;
  if (status >= 500) return new ApiError('network', 'network');
  if (status === 401) return isHost ? new ApiError('auth', 'auth') : new ApiError('config', 'config_error');
  const body = await readJson(res);
  const code = body && typeof body.code === 'string' ? body.code : '';
  const message = body && typeof body.message === 'string' ? body.message : '';
  if (status === 400 && code === 'P0001') {
    if (message === 'not_found') return new ApiError('not_found', 'not_found');
    return new ApiError('field', message || 'invalid_input');
  }
  if (status === 400 && code === '23514') return new ApiError('field', 'invalid_input');
  // 403 means signed in but not allowed: a permission error, not a sign-out.
  if (isHost && status === 403) return new ApiError('permission', 'permission');
  // 404 and any other unexpected 4xx: wrong URL, key, or request shape.
  return new ApiError('config', 'config_error');
}

/**
 * Send a request and map failures.
 * @param {string} method
 * @param {string} path Path starting with '/'.
 * @param {{ body?: unknown, token?: string, prefer?: string }} opts
 * @returns {Promise<Response>}
 */
async function send(method, path, opts) {
  const { url, key } = getBase();
  /** @type {Record<string, string>} */
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  const isHost = opts.token !== undefined;
  if (isHost) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.prefer) headers.Prefer = opts.prefer;
  /** @type {Response} */
  let res;
  try {
    res = await fetch(url + path, {
      method,
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
  } catch {
    throw new ApiError('network', 'network');
  }
  if (!res.ok) throw await toError(res, isHost);
  return res;
}

/**
 * Call a Postgres function: POST /rest/v1/rpc/<fn>.
 * @param {string} fn Function name, e.g. 'submit_rsvp'.
 * @param {Record<string, unknown>} params
 * @returns {Promise<any>} The function result (object, array, or null).
 * @throws {ApiError}
 */
export async function rpc(fn, params) {
  const res = await send('POST', `/rest/v1/rpc/${encodeURIComponent(fn)}`, { body: params });
  return readJson(res);
}

/**
 * Host GET on a table path, e.g. '/rest/v1/rsvps?year=eq.2026&...'.
 * @param {string} path
 * @param {string} token Access token.
 * @returns {Promise<any[]>}
 * @throws {ApiError}
 */
export async function hostGet(path, token) {
  const res = await send('GET', path, { token });
  const data = await readJson(res);
  return Array.isArray(data) ? data : [];
}

/**
 * Host PATCH with Prefer: return=representation.
 * @param {string} path
 * @param {Record<string, unknown>} body
 * @param {string} token Access token.
 * @returns {Promise<any[]>}
 * @throws {ApiError}
 */
export async function hostPatch(path, body, token) {
  const res = await send('PATCH', path, { body, token, prefer: 'return=representation' });
  const data = await readJson(res);
  return Array.isArray(data) ? data : [];
}

/**
 * Host DELETE with Prefer: return=minimal.
 * @param {string} path
 * @param {string} token Access token.
 * @returns {Promise<void>}
 * @throws {ApiError}
 */
export async function hostDelete(path, token) {
  await send('DELETE', path, { token, prefer: 'return=minimal' });
}
