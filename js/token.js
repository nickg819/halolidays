// Per-device edit token and the list of dish ids this device created.

const TOKEN_KEY = 'halolidays:token';
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/** In-memory fallback when localStorage is missing or throws (private mode). @type {Map<string, string>} */
const memory = new Map();

/**
 * @param {string} key
 * @returns {string | null}
 */
function load(key) {
  try {
    const value = localStorage.getItem(key);
    if (value !== null) return value;
  } catch {
    // fall through to memory
  }
  return memory.has(key) ? /** @type {string} */ (memory.get(key)) : null;
}

/**
 * @param {string} key
 * @param {string} value
 * @returns {void}
 */
function save(key, value) {
  memory.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    // memory copy is enough for this page load
  }
}

/**
 * @param {Uint8Array} bytes
 * @returns {string}
 */
function base64url(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Return this device's 43-char base64url token (32 random bytes),
 * creating and storing it in localStorage['halolidays:token'] if missing.
 * @returns {string}
 */
export function deviceToken() {
  const existing = load(TOKEN_KEY);
  if (existing && TOKEN_RE.test(existing)) return existing;
  const token = base64url(crypto.getRandomValues(new Uint8Array(32)));
  save(TOKEN_KEY, token);
  return token;
}

/**
 * @param {number} year
 * @returns {string}
 */
function dishKey(year) {
  return `halolidays:dishes:${year}`;
}

/**
 * @param {number} year
 * @param {string[]} ids
 * @returns {void}
 */
function saveIds(year, ids) {
  save(dishKey(year), JSON.stringify(ids));
}

/**
 * Dish ids this device created for a year.
 * @param {number} year
 * @returns {string[]}
 */
export function myDishIds(year) {
  const raw = load(dishKey(year));
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Remember a dish id as created by this device.
 * @param {number} year
 * @param {string} id
 * @returns {void}
 */
export function rememberDish(year, id) {
  const ids = myDishIds(year);
  if (!ids.includes(id)) ids.push(id);
  saveIds(year, ids);
}

/**
 * Forget a dish id.
 * @param {number} year
 * @param {string} id
 * @returns {void}
 */
export function forgetDish(year, id) {
  saveIds(year, myDishIds(year).filter((x) => x !== id));
}

/**
 * New UUID via crypto.randomUUID().
 * @returns {string}
 */
export function newId() {
  return crypto.randomUUID();
}
