// Host page: sign-in prompt, host check, totals, replies table with Delete (confirm),
// dishes table with Edit and Delete, two CSV downloads.
// Guest text is only ever set with textContent.

import { ApiError, hostDelete, hostGet, hostPatch } from './api.js';
import { getSession, readSessionFromHash, refresh, requestLink, signOut } from './auth.js';
import { validateDish } from './validate.js';

/**
 * @typedef {object} Rsvp
 * @property {string} id
 * @property {string} name
 * @property {string} answer 'going' | 'maybe' | 'cant'
 * @property {number} party_size
 * @property {string} note
 * @property {string} created_at
 * @property {string} updated_at
 */

/**
 * @typedef {object} Dish
 * @property {string} id
 * @property {string} name
 * @property {string} dish
 * @property {string} created_at
 * @property {string} updated_at
 */

/**
 * @typedef {object} CsvColumn
 * @property {string} key Property name on each row.
 * @property {string} label Header text.
 */

const TIME_ZONE = 'America/Los_Angeles';

/** @type {Record<string, string>} */
const ANSWER_LABELS = { going: 'Going', maybe: 'Maybe', cant: "Can't go" };

/** Thrown when the session is gone and refresh did not help. */
class SignedOut extends Error {
  constructor() {
    super('signed_out');
    this.name = 'SignedOut';
  }
}

// ---------------------------------------------------------------------------
// Pure helpers (exported for unit tests)
// ---------------------------------------------------------------------------

/**
 * Headcount totals for a list of replies.
 * @param {Array<Pick<Rsvp, 'answer' | 'party_size'>>} rsvps
 * @returns {{ going: number, maybe: number, cant: number }} People going, people maybe, households that can't go.
 */
export function totals(rsvps) {
  const out = { going: 0, maybe: 0, cant: 0 };
  for (const r of rsvps) {
    const size = Number(r.party_size) || 0;
    if (r.answer === 'going') out.going += size;
    else if (r.answer === 'maybe') out.maybe += size;
    else if (r.answer === 'cant') out.cant += 1;
  }
  return out;
}

/**
 * One CSV cell: formula guard, then RFC 4180 quoting.
 * @param {unknown} value
 * @returns {string}
 */
export function csvCell(value) {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text) || /^\s|\s$/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

/**
 * Build CSV text. Rows end with CRLF.
 * @param {Array<Record<string, unknown>>} rows
 * @param {CsvColumn[]} columns
 * @returns {string}
 */
export function toCsv(rows, columns) {
  const lines = [columns.map((c) => csvCell(c.label)).join(',')];
  for (const row of rows) {
    lines.push(columns.map((c) => csvCell(row[c.key])).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}

/**
 * Short Los Angeles time for the tables, e.g. "Dec 9, 2:05 PM".
 * @param {string} iso
 * @returns {string}
 */
export function formatTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(d);
}

/**
 * Sortable Los Angeles time for CSV, e.g. "2026-12-09 14:05".
 * @param {string} iso
 * @returns {string}
 */
export function formatCsvTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  /** @type {Record<string, string>} */
  const p = {};
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  for (const part of parts) p[part.type] = part.value;
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

/** @type {CsvColumn[]} */
const RSVP_COLUMNS = [
  { key: 'name', label: 'Name' },
  { key: 'answer', label: 'Answer' },
  { key: 'party_size', label: 'Party size' },
  { key: 'note', label: 'Note' },
  { key: 'created', label: 'Replied (Pacific)' },
  { key: 'updated', label: 'Last changed (Pacific)' },
];

/** @type {CsvColumn[]} */
const DISH_COLUMNS = [
  { key: 'name', label: 'Name' },
  { key: 'dish', label: 'Dish' },
  { key: 'created', label: 'Added (Pacific)' },
  { key: 'updated', label: 'Last changed (Pacific)' },
];

/**
 * @param {Rsvp[]} rsvps
 * @returns {string}
 */
export function rsvpsCsv(rsvps) {
  return toCsv(
    rsvps.map((r) => ({
      name: r.name,
      answer: ANSWER_LABELS[r.answer] ?? r.answer,
      party_size: r.party_size,
      note: r.note,
      created: formatCsvTime(r.created_at),
      updated: formatCsvTime(r.updated_at),
    })),
    RSVP_COLUMNS,
  );
}

/**
 * @param {Dish[]} dishes
 * @returns {string}
 */
export function dishesCsv(dishes) {
  return toCsv(
    dishes.map((d) => ({
      name: d.name,
      dish: d.dish,
      created: formatCsvTime(d.created_at),
      updated: formatCsvTime(d.updated_at),
    })),
    DISH_COLUMNS,
  );
}

// ---------------------------------------------------------------------------
// DOM helpers
// ---------------------------------------------------------------------------

/**
 * Create an element. Text goes through textContent only.
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {{ className?: string, text?: string, attrs?: Record<string, string> }} [opts]
 * @param {Array<Node | null | false>} [children]
 * @returns {HTMLElementTagNameMap[K]}
 */
function h(tag, opts = {}, children = []) {
  const node = document.createElement(tag);
  if (opts.className) node.className = opts.className;
  if (opts.text !== undefined) node.textContent = opts.text;
  if (opts.attrs) for (const [k, v] of Object.entries(opts.attrs)) node.setAttribute(k, v);
  for (const child of children) if (child) node.append(child);
  return node;
}

/**
 * @param {string} label
 * @param {string} className
 * @param {() => void} onClick
 * @returns {HTMLButtonElement}
 */
function button(label, className, onClick) {
  const b = h('button', { className, text: label, attrs: { type: 'button' } });
  b.addEventListener('click', onClick);
  return b;
}

/**
 * Trigger a CSV file download.
 * @param {string} filename
 * @param {string} csv
 * @returns {void}
 */
function download(filename, csv) {
  const blob = new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { attrs: { href: url, download: filename } });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------------------------------------------------------------------------
// Auth wrapper
// ---------------------------------------------------------------------------

/**
 * @param {unknown} err
 * @returns {boolean}
 */
function isAuthError(err) {
  return err instanceof ApiError && err.kind === 'auth';
}

/**
 * @param {unknown} err
 * @returns {boolean}
 */
function isPermissionError(err) {
  return err instanceof ApiError && err.kind === 'permission';
}

const NO_PERMISSION = "You don't have permission to do that.";

/**
 * Run a host call with the current token. On 401, refresh once and retry.
 * A network failure during refresh rejects with ApiError 'network' and keeps the session.
 * @template T
 * @param {(token: string) => Promise<T>} fn
 * @returns {Promise<T>}
 * @throws {SignedOut | ApiError}
 */
async function authed(fn) {
  let session = getSession();
  if (!session) throw new SignedOut();
  if (session.expires_at <= Date.now() + 30_000) {
    session = await refresh();
    if (!session) throw new SignedOut();
  }
  try {
    return await fn(session.access_token);
  } catch (err) {
    if (!isAuthError(err)) throw err;
  }
  const next = await refresh();
  if (!next) throw new SignedOut();
  try {
    return await fn(next.access_token);
  } catch (err) {
    if (isAuthError(err)) throw new SignedOut();
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

/**
 * Mount the host dashboard into an element.
 * @param {HTMLElement} el
 * @param {{ year: number }} options
 * @returns {Promise<void>}
 */
export async function mountHost(el, { year }) {
  const link = readSessionFromHash();

  /** @type {Rsvp[]} */
  let rsvps = [];
  /** @type {Dish[]} */
  let dishes = [];
  /** @type {string | null} */
  let editingId = null;

  const status = h('p', { className: 'host-status', attrs: { role: 'status', 'aria-live': 'polite' } });

  /**
   * @param {string} text
   * @returns {void}
   */
  function say(text) {
    status.textContent = text;
  }

  /**
   * @param {Node[]} nodes
   * @returns {void}
   */
  function show(nodes) {
    el.replaceChildren(...nodes);
  }

  /**
   * @param {string} [notice]
   * @returns {void}
   */
  function renderSignIn(notice) {
    const input = h('input', {
      attrs: { id: 'host-email', type: 'email', name: 'email', autocomplete: 'email', required: '' },
    });
    const submit = h('button', { className: 'btn btn-primary', text: 'Send sign-in link', attrs: { type: 'submit' } });
    const error = h('p', { className: 'host-error', attrs: { role: 'alert' } });
    const form = h('form', { className: 'host-signin', attrs: { novalidate: '' } }, [
      h('label', { text: 'Email', attrs: { for: 'host-email' } }),
      input,
      error,
      submit,
    ]);
    const box = h('div', {}, [form]);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      const email = input.value.trim();
      if (!email || !input.checkValidity()) {
        error.textContent = 'Enter your email.';
        input.focus();
        return;
      }
      error.textContent = '';
      submit.disabled = true;
      submit.textContent = 'Sending';
      try {
        await requestLink(email);
        box.replaceChildren(h('p', { className: 'host-sent', text: 'Check your email for a sign-in link.' }));
      } catch (err) {
        error.textContent =
          err instanceof ApiError && err.code === 'rate_limited'
            ? 'Too many tries. Wait a few minutes and try again.'
            : "Couldn't send the link. Check your connection and try again.";
        submit.disabled = false;
        submit.textContent = 'Send sign-in link';
      }
    });
    show([
      h('h1', { text: 'Halolidays host' }),
      notice ? h('p', { className: 'host-notice', text: notice }) : null,
      h('p', { text: 'Sign in with your host email and we will send you a link.' }),
      box,
    ].filter((n) => n !== null));
  }

  /** @returns {Promise<void>} */
  async function doSignOut() {
    await signOut();
    renderSignIn();
  }

  /**
   * Handle an error from a host call.
   * @param {unknown} err
   * @param {string} message Shown when it isn't a sign-out.
   * @returns {void}
   */
  function fail(err, message) {
    if (err instanceof SignedOut) {
      void signOut();
      renderSignIn('Your session ended. Sign in again.');
      return;
    }
    say(isPermissionError(err) ? NO_PERMISSION : message);
  }

  const totalsBox = h('div', { className: 'host-totals' });
  const repliesBox = h('div', { className: 'host-section-body' });
  const dishesBox = h('div', { className: 'host-section-body' });

  /** @returns {void} */
  function renderTotals() {
    const t = totals(rsvps);
    /**
     * @param {number} n
     * @param {string} label
     * @returns {HTMLElement}
     */
    const stat = (n, label) =>
      h('div', { className: 'host-stat' }, [
        h('span', { className: 'host-stat-num', text: String(n) }),
        h('span', { className: 'host-stat-label', text: label }),
      ]);
    totalsBox.replaceChildren(
      stat(t.going, t.going === 1 ? 'person going' : 'people going'),
      stat(t.maybe, t.maybe === 1 ? 'person maybe' : 'people maybe'),
      stat(t.cant, t.cant === 1 ? "household can't go" : "households can't go"),
    );
  }

  /**
   * @param {string[]} labels
   * @returns {HTMLTableSectionElement}
   */
  function thead(labels) {
    return h('thead', {}, [h('tr', {}, labels.map((l) => h('th', { text: l, attrs: { scope: 'col' } })))]);
  }

  /** @returns {void} */
  function renderReplies() {
    if (rsvps.length === 0) {
      repliesBox.replaceChildren(h('p', { className: 'host-empty', text: 'No replies yet.' }));
      return;
    }
    const body = h('tbody');
    for (const r of rsvps) {
      const del = button('Delete', 'btn btn-small btn-danger', () => void deleteReply(r, del));
      del.setAttribute('aria-label', `Delete reply from ${r.name}`);
      body.append(
        h('tr', { attrs: { 'data-id': r.id } }, [
          h('td', { className: 'col-name', text: r.name }),
          h('td', { text: ANSWER_LABELS[r.answer] ?? r.answer }),
          h('td', { className: 'col-num', text: String(r.party_size) }),
          h('td', { className: 'col-note', text: r.note }),
          h('td', { className: 'col-time', text: formatTime(r.updated_at || r.created_at) }),
          h('td', { className: 'col-actions' }, [del]),
        ]),
      );
    }
    repliesBox.replaceChildren(
      h('div', { className: 'table-wrap' }, [
        h('table', { className: 'host-table host-replies' }, [
          thead(['Name', 'Answer', 'Party size', 'Note', 'Time', '']),
          body,
        ]),
      ]),
    );
  }

  /**
   * @param {Rsvp} r
   * @param {HTMLButtonElement} btn
   * @returns {Promise<void>}
   */
  async function deleteReply(r, btn) {
    if (btn.disabled) return;
    if (!window.confirm(`Delete the reply from ${r.name}?`)) return;
    btn.disabled = true;
    say('');
    try {
      await authed((token) => hostDelete(`/rest/v1/rsvps?id=eq.${encodeURIComponent(r.id)}`, token));
      rsvps = rsvps.filter((x) => x.id !== r.id);
      renderTotals();
      renderReplies();
      say('Reply deleted.');
    } catch (err) {
      btn.disabled = false;
      fail(err, "Couldn't delete that reply. Try again.");
    }
  }

  /** @returns {void} */
  function renderDishes() {
    if (dishes.length === 0) {
      dishesBox.replaceChildren(h('p', { className: 'host-empty', text: 'No dishes yet.' }));
      return;
    }
    const body = h('tbody');
    for (const d of dishes) body.append(d.id === editingId ? editRow(d) : viewRow(d));
    dishesBox.replaceChildren(
      h('div', { className: 'table-wrap' }, [
        h('table', { className: 'host-table host-dishes' }, [thead(['Dish', 'Name', 'Time', '']), body]),
      ]),
    );
  }

  /**
   * @param {Dish} d
   * @returns {HTMLTableRowElement}
   */
  function viewRow(d) {
    const edit = button('Edit', 'btn btn-small btn-secondary', () => {
      editingId = d.id;
      say('');
      renderDishes();
      const first = dishesBox.querySelector('input');
      if (first) first.focus();
    });
    edit.setAttribute('aria-label', `Edit ${d.dish}`);
    const del = button('Delete', 'btn btn-small btn-danger', () => void deleteDish(d, del));
    del.setAttribute('aria-label', `Delete ${d.dish}`);
    return h('tr', { attrs: { 'data-id': d.id } }, [
      h('td', { className: 'col-dish', text: d.dish }),
      h('td', { className: 'col-name', text: d.name }),
      h('td', { className: 'col-time', text: formatTime(d.updated_at || d.created_at) }),
      h('td', { className: 'col-actions' }, [edit, del]),
    ]);
  }

  /**
   * @param {Dish} d
   * @returns {HTMLTableRowElement}
   */
  function editRow(d) {
    const dishInput = h('input', { attrs: { type: 'text', 'aria-label': 'Dish', maxlength: '80' } });
    dishInput.value = d.dish;
    const nameInput = h('input', { attrs: { type: 'text', 'aria-label': 'Name', maxlength: '40' } });
    nameInput.value = d.name;
    const error = h('p', { className: 'host-error', attrs: { role: 'alert' } });
    const save = button('Save', 'btn btn-small btn-primary', () => void saveDish(d, dishInput, nameInput, error, save));
    const cancel = button('Cancel', 'btn btn-small btn-plain', () => {
      editingId = null;
      renderDishes();
    });
    return h('tr', { className: 'editing', attrs: { 'data-id': d.id } }, [
      h('td', { className: 'col-dish' }, [dishInput, error]),
      h('td', { className: 'col-name' }, [nameInput]),
      h('td', { className: 'col-time', text: formatTime(d.updated_at || d.created_at) }),
      h('td', { className: 'col-actions' }, [save, cancel]),
    ]);
  }

  /**
   * @param {Dish} d
   * @param {HTMLInputElement} dishInput
   * @param {HTMLInputElement} nameInput
   * @param {HTMLElement} error
   * @param {HTMLButtonElement} save
   * @returns {Promise<void>}
   */
  async function saveDish(d, dishInput, nameInput, error, save) {
    if (save.disabled) return;
    const next = { dish: dishInput.value.trim(), name: nameInput.value.trim() };
    const problems = validateDish(next);
    const messages = Object.values(problems);
    if (messages.length > 0) {
      error.textContent = messages.join(' ');
      return;
    }
    error.textContent = '';
    save.disabled = true;
    say('');
    try {
      const rows = await authed((token) =>
        hostPatch(
          `/rest/v1/dishes?id=eq.${encodeURIComponent(d.id)}&select=id,name,dish,created_at,updated_at`,
          next,
          token,
        ),
      );
      editingId = null;
      if (Array.isArray(rows) && rows.length > 0) {
        const updated = /** @type {Dish} */ (rows[0]);
        dishes = dishes.map((x) => (x.id === d.id ? { ...x, ...updated } : x));
        say('Dish saved.');
      } else {
        dishes = dishes.filter((x) => x.id !== d.id);
        say('That dish was already removed.');
      }
      renderDishes();
    } catch (err) {
      save.disabled = false;
      fail(err, "Couldn't save that dish. Try again.");
    }
  }

  /**
   * @param {Dish} d
   * @param {HTMLButtonElement} btn
   * @returns {Promise<void>}
   */
  async function deleteDish(d, btn) {
    if (btn.disabled) return;
    if (!window.confirm(`Delete ${d.dish} from ${d.name}?`)) return;
    btn.disabled = true;
    say('');
    try {
      await authed((token) => hostDelete(`/rest/v1/dishes?id=eq.${encodeURIComponent(d.id)}`, token));
      dishes = dishes.filter((x) => x.id !== d.id);
      if (editingId === d.id) editingId = null;
      renderDishes();
      say('Dish deleted.');
    } catch (err) {
      btn.disabled = false;
      fail(err, "Couldn't delete that dish. Try again.");
    }
  }

  /** @returns {void} */
  function renderDashboard() {
    renderTotals();
    renderReplies();
    renderDishes();
    const repliesCsv = button('Download replies CSV', 'btn btn-small btn-secondary', () =>
      download(`halolidays-${year}-replies.csv`, rsvpsCsv(rsvps)),
    );
    const foodCsv = button('Download food CSV', 'btn btn-small btn-secondary', () =>
      download(`halolidays-${year}-food.csv`, dishesCsv(dishes)),
    );
    show([
      h('div', { className: 'host-head' }, [
        h('h1', { text: `Halolidays ${year}` }),
        button('Sign out', 'btn btn-small btn-plain', () => void doSignOut()),
      ]),
      totalsBox,
      status,
      h('section', { className: 'host-section', attrs: { 'aria-labelledby': 'host-replies-h' } }, [
        h('div', { className: 'host-section-head' }, [
          h('h2', { text: 'Replies', attrs: { id: 'host-replies-h' } }),
          repliesCsv,
        ]),
        repliesBox,
      ]),
      h('section', { className: 'host-section', attrs: { 'aria-labelledby': 'host-food-h' } }, [
        h('div', { className: 'host-section-head' }, [h('h2', { text: 'Food', attrs: { id: 'host-food-h' } }), foodCsv]),
        dishesBox,
      ]),
    ]);
  }

  /** @returns {Promise<void>} */
  async function load() {
    show([h('h1', { text: 'Halolidays host' }), h('p', { className: 'host-loading', text: 'Loading' })]);
    try {
      const hosts = await authed((token) => hostGet('/rest/v1/hosts?select=user_id', token));
      if (!Array.isArray(hosts) || hosts.length === 0) {
        show([
          h('h1', { text: 'Halolidays host' }),
          h('p', { className: 'host-notice', text: "This account isn't a host." }),
          button('Sign out', 'btn btn-primary', () => void doSignOut()),
        ]);
        return;
      }
      const y = encodeURIComponent(String(year));
      const [r, d] = await Promise.all([
        authed((token) =>
          hostGet(
            `/rest/v1/rsvps?year=eq.${y}&select=id,name,answer,party_size,note,created_at,updated_at&order=created_at.asc`,
            token,
          ),
        ),
        authed((token) =>
          hostGet(`/rest/v1/dishes?year=eq.${y}&select=id,name,dish,created_at,updated_at&order=created_at.asc`, token),
        ),
      ]);
      rsvps = Array.isArray(r) ? r : [];
      dishes = Array.isArray(d) ? d : [];
      editingId = null;
      say('');
      renderDashboard();
    } catch (err) {
      if (err instanceof SignedOut) {
        fail(err, '');
        return;
      }
      if (isPermissionError(err)) {
        show([
          h('h1', { text: 'Halolidays host' }),
          h('p', { className: 'host-error', text: "You don't have permission to see this." }),
          button('Try again', 'btn btn-primary', () => void load()),
          button('Sign out', 'btn btn-plain', () => void doSignOut()),
        ]);
        return;
      }
      show([
        h('h1', { text: 'Halolidays host' }),
        h('p', { className: 'host-error', text: "Couldn't load replies. Check your connection and try again." }),
        button('Try again', 'btn btn-primary', () => void load()),
      ]);
    }
  }

  if (!getSession()) {
    renderSignIn(link.error ? 'That link expired. Send a new one.' : undefined);
    return;
  }
  await load();
}

// Auto-mount when loaded by host/index.html (<main id="host" data-mount="host">).
// Importing this module elsewhere (tests) does nothing.
if (typeof document !== 'undefined') {
  const root = document.querySelector('main[data-mount="host"]');
  if (root instanceof HTMLElement) {
    void mountHost(root, { year: Number(root.dataset.year) });
  }
}
