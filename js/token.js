// Per-device edit token and the list of dish ids this device created.

/**
 * Return this device's 43-char base64url token (32 random bytes),
 * creating and storing it in localStorage['halolidays:token'] if missing.
 * @returns {string}
 */
export function deviceToken() {
  throw new Error('not implemented');
}

/**
 * Dish ids this device created for a year.
 * @param {number} year
 * @returns {string[]}
 */
export function myDishIds(year) {
  throw new Error('not implemented');
}

/**
 * Remember a dish id as created by this device.
 * @param {number} year
 * @param {string} id
 * @returns {void}
 */
export function rememberDish(year, id) {
  throw new Error('not implemented');
}

/**
 * Forget a dish id.
 * @param {number} year
 * @param {string} id
 * @returns {void}
 */
export function forgetDish(year, id) {
  throw new Error('not implemented');
}

/**
 * New UUID via crypto.randomUUID().
 * @returns {string}
 */
export function newId() {
  throw new Error('not implemented');
}
