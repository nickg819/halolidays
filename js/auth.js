// Host auth via Supabase Auth REST (email magic link). Session lives in sessionStorage.

import { ApiError, getBase } from './api.js';

const STORAGE_KEY = 'halolidays:host';

/**
 * @typedef {object} Session
 * @property {string} access_token
 * @property {string} refresh_token
 * @property {number} expires_at Epoch milliseconds.
 */

/**
 * @param {unknown} value
 * @returns {value is Session}
 */
function isSession(value) {
  if (!value || typeof value !== 'object') return false;
  const s = /** @type {Record<string, unknown>} */ (value);
  return (
    typeof s.access_token === 'string' &&
    s.access_token !== '' &&
    typeof s.refresh_token === 'string' &&
    typeof s.expires_at === 'number'
  );
}

/**
 * @param {Session} session
 * @returns {void}
 */
function store(session) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Storage blocked: the session lasts only for this page view.
  }
}

/** @returns {void} */
function clear() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to clear.
  }
}

/**
 * Build a session from an auth response (hash params or token JSON).
 * @param {{ access_token?: unknown, refresh_token?: unknown, expires_in?: unknown, expires_at?: unknown }} data
 * @returns {Session | null}
 */
function toSession(data) {
  const access = typeof data.access_token === 'string' ? data.access_token : '';
  const refreshToken = typeof data.refresh_token === 'string' ? data.refresh_token : '';
  if (!access) return null;
  const expiresIn = Number(data.expires_in);
  const expiresAtSec = Number(data.expires_at);
  let expiresAt;
  if (Number.isFinite(expiresIn) && expiresIn > 0) {
    expiresAt = Date.now() + expiresIn * 1000;
  } else if (Number.isFinite(expiresAtSec) && expiresAtSec > 0) {
    expiresAt = expiresAtSec * 1000;
  } else {
    expiresAt = Date.now() + 3600 * 1000;
  }
  return { access_token: access, refresh_token: refreshToken, expires_at: expiresAt };
}

/**
 * Read the magic-link URL hash: store a session if there is one, and clear the hash.
 * `error` is true when the link came back with `#error=...` (expired or already used).
 * @returns {{ session: Session | null, error: boolean }}
 */
export function readSessionFromHash() {
  const hash = location.hash.startsWith('#') ? location.hash.slice(1) : location.hash;
  if (!hash) return { session: null, error: false };
  const params = new URLSearchParams(hash);
  const error = params.has('error') || params.has('error_code');
  if (!params.has('access_token') && !error) return { session: null, error: false };
  history.replaceState(null, '', location.pathname + location.search);
  if (error) return { session: null, error: true };
  const session = toSession({
    access_token: params.get('access_token'),
    refresh_token: params.get('refresh_token'),
    expires_in: params.get('expires_in'),
    expires_at: params.get('expires_at'),
  });
  if (session) store(session);
  return { session, error: false };
}

/**
 * Current stored session, or null.
 * @returns {Session | null}
 */
export function getSession() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isSession(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Headers for an Auth REST call.
 * @param {string} [token]
 * @returns {Record<string, string>}
 */
function headers(token) {
  const { key } = getBase();
  /** @type {Record<string, string>} */
  const h = { apikey: key, 'Content-Type': 'application/json' };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

/**
 * Request a magic link. Resolves for 200, 400 and 422 alike, so the response
 * never tells whether an email has an account.
 * Rejects with ApiError: 'rate_limited' for 429, 'network' for 5xx, any other
 * status, or a request that never reaches the server.
 * @param {string} email
 * @returns {Promise<void>}
 * @throws {ApiError}
 */
export async function requestLink(email) {
  const { url } = getBase();
  const redirect = `${location.origin}/host/`;
  let res;
  try {
    res = await fetch(`${url}/auth/v1/otp?redirect_to=${encodeURIComponent(redirect)}`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ email: email.trim(), create_user: false }),
    });
  } catch {
    throw new ApiError('network', 'network');
  }
  if (res.status === 200 || res.status === 400 || res.status === 422) return;
  if (res.status === 429) throw new ApiError('network', 'rate_limited');
  throw new ApiError('network', 'network');
}

/** @type {Promise<Session | null> | null} */
let pendingRefresh = null;

/**
 * Exchange the refresh token for a new session. Null (and the session cleared)
 * when the server rejects it. A network failure keeps the session and rejects
 * with ApiError 'network', so the caller can offer Try again.
 * Calls made while one is in flight share it, so a rotated refresh token is used once.
 * @returns {Promise<Session | null>}
 * @throws {ApiError}
 */
export function refresh() {
  if (!pendingRefresh) {
    pendingRefresh = doRefresh().finally(() => {
      pendingRefresh = null;
    });
  }
  return pendingRefresh;
}

/**
 * @returns {Promise<Session | null>}
 * @throws {ApiError}
 */
async function doRefresh() {
  const current = getSession();
  if (!current || !current.refresh_token) {
    clear();
    return null;
  }
  const { url } = getBase();
  let res;
  try {
    res = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ refresh_token: current.refresh_token }),
    });
  } catch {
    throw new ApiError('network', 'network');
  }
  if (res.status >= 500) throw new ApiError('network', 'network');
  if (!res.ok) {
    clear();
    return null;
  }
  let data;
  try {
    data = await res.json();
  } catch {
    clear();
    return null;
  }
  const session = data && typeof data === 'object' ? toSession(data) : null;
  if (!session) {
    clear();
    return null;
  }
  store(session);
  return session;
}

/**
 * Log out and clear the stored session.
 * @returns {Promise<void>}
 */
export async function signOut() {
  const current = getSession();
  clear();
  if (!current) return;
  try {
    const { url } = getBase();
    await fetch(`${url}/auth/v1/logout`, { method: 'POST', headers: headers(current.access_token) });
  } catch {
    // Signed out locally either way.
  }
}
