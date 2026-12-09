// Thin fetch wrapper for Supabase REST (guest RPC and host tables).

/** @typedef {'field' | 'not_found' | 'network' | 'auth' | 'config'} ApiErrorKind */

export class ApiError extends Error {
  /**
   * @param {ApiErrorKind} kind
   * @param {string} code Error code, e.g. 'invalid_name', 'invalid_input', 'not_found', 'network', 'config_error'.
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

/**
 * Override the base URL and key (tests and the local mock).
 * @param {string} url
 * @param {string} key
 * @returns {void}
 */
export function setBase(url, key) {
  throw new Error('not implemented');
}

/**
 * Call a Postgres function: POST /rest/v1/rpc/<fn>.
 * @param {string} fn Function name, e.g. 'submit_rsvp'.
 * @param {Record<string, unknown>} params
 * @returns {Promise<any>} The function result (object, array, or null).
 * @throws {ApiError}
 */
export async function rpc(fn, params) {
  throw new Error('not implemented');
}

/**
 * Host GET on a table path, e.g. '/rest/v1/rsvps?year=eq.2026&...'.
 * @param {string} path
 * @param {string} token Access token.
 * @returns {Promise<any[]>}
 * @throws {ApiError}
 */
export async function hostGet(path, token) {
  throw new Error('not implemented');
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
  throw new Error('not implemented');
}

/**
 * Host DELETE with Prefer: return=minimal.
 * @param {string} path
 * @param {string} token Access token.
 * @returns {Promise<void>}
 * @throws {ApiError}
 */
export async function hostDelete(path, token) {
  throw new Error('not implemented');
}
