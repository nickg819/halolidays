// Host auth via Supabase Auth REST (email magic link). Session lives in sessionStorage.

/**
 * @typedef {object} Session
 * @property {string} access_token
 * @property {string} refresh_token
 * @property {number} expires_at Epoch milliseconds.
 */

/**
 * Read a session from the magic-link URL hash, store it, and clear the hash.
 * @returns {Session | null}
 */
export function readSessionFromHash() {
  throw new Error('not implemented');
}

/**
 * Current stored session, or null.
 * @returns {Session | null}
 */
export function getSession() {
  throw new Error('not implemented');
}

/**
 * Request a magic link. Resolves the same way for unknown emails.
 * @param {string} email
 * @returns {Promise<void>}
 */
export async function requestLink(email) {
  throw new Error('not implemented');
}

/**
 * Exchange the refresh token for a new session. Null if refresh fails.
 * @returns {Promise<Session | null>}
 */
export async function refresh() {
  throw new Error('not implemented');
}

/**
 * Log out and clear the stored session.
 * @returns {Promise<void>}
 */
export async function signOut() {
  throw new Error('not implemented');
}
