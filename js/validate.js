// Client-side validation. Same limits as the SQL checks.

/**
 * @typedef {object} RsvpInput
 * @property {string} name
 * @property {string} answer 'going' | 'maybe' | 'cant'
 * @property {number} party_size
 * @property {string} note
 */

/**
 * @typedef {object} DishInput
 * @property {string} name
 * @property {string} dish
 */

/**
 * Validate an RSVP. Empty object means valid.
 * @param {RsvpInput} input
 * @returns {Record<string, string>} Map of field name to error message.
 */
export function validateRsvp({ name, answer, party_size, note }) {
  throw new Error('not implemented');
}

/**
 * Validate a dish. Empty object means valid.
 * @param {DishInput} input
 * @returns {Record<string, string>} Map of field name to error message.
 */
export function validateDish({ name, dish }) {
  throw new Error('not implemented');
}
