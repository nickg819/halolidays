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

const ANSWERS = ['going', 'maybe', 'cant'];

/**
 * Trimmed string, or '' for anything that isn't a string.
 * @param {unknown} value
 * @returns {string}
 */
function clean(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Length in code points, like Postgres char_length.
 * @param {string} s
 * @returns {number}
 */
function len(s) {
  return [...s].length;
}

/**
 * Validate an RSVP. Empty object means valid.
 * @param {RsvpInput} input
 * @returns {Record<string, string>} Map of field name to error message.
 */
export function validateRsvp({ name, answer, party_size, note }) {
  /** @type {Record<string, string>} */
  const errors = {};
  const n = clean(name);
  if (!n) errors.name = 'Add your name.';
  else if (len(n) > 80) errors.name = 'Keep it under 80 characters.';

  if (!ANSWERS.includes(answer)) errors.answer = 'Pick an answer.';
  else if (answer !== 'cant') {
    const size = Number(party_size);
    if (!Number.isInteger(size) || size < 1 || size > 20) errors.party_size = 'Party size is 1 to 20.';
  }

  if (len(clean(note)) > 300) errors.note = 'Keep notes under 300 characters.';
  return errors;
}

/**
 * Validate a dish. Empty object means valid.
 * @param {DishInput} input
 * @returns {Record<string, string>} Map of field name to error message.
 */
export function validateDish({ name, dish }) {
  /** @type {Record<string, string>} */
  const errors = {};
  const n = clean(name);
  if (!n) errors.name = 'Add your name.';
  else if (len(n) > 40) errors.name = 'Keep it under 40 characters.';

  const d = clean(dish);
  if (!d) errors.dish = 'Add a dish.';
  else if (len(d) > 80) errors.dish = 'Keep it under 80 characters.';
  return errors;
}
