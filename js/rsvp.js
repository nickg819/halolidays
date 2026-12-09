// Guest RSVP widget: form, saved view with Change reply, errors with Try again,
// late notice when RSVP_BY has passed, single-flight submit.
// Guest text is only ever set through textContent or form values.

import { rpc, ApiError } from './api.js';
import { deviceToken } from './token.js';
import { validateRsvp } from './validate.js';
import { RSVP_BY } from './config.js';

const NOTE_MAX = 300;

/** @type {Record<string, string>} */
const ANSWER_LABELS = { going: 'Going', maybe: 'Maybe', cant: "Can't go" };

/** Server field error codes mapped to a field and a short message. */
/** @type {Record<string, [string, string]>} */
const FIELD_CODES = {
  invalid_name: ['name', 'Please add your name.'],
  invalid_answer: ['answer', 'Please pick one.'],
  invalid_party_size: ['party_size', 'Enter a number from 1 to 20.'],
  invalid_note: ['note', 'Use up to 300 characters.'],
};

/**
 * @typedef {object} SavedRsvp
 * @property {string | null} [id]
 * @property {string} name
 * @property {string} answer
 * @property {number} party_size
 * @property {string} note
 */

/**
 * Create an element. Strings in children become text nodes, never HTML.
 * @param {string} tag
 * @param {Record<string, string | boolean>} [attrs]
 * @param {(Node | string)[]} [children]
 * @returns {HTMLElement}
 */
function h(tag, attrs = {}, children = []) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false) continue;
    el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children);
  return el;
}

/**
 * Parse RSVP_BY (YYYY-MM-DD) as a local date. Null if missing or malformed.
 * @param {string | null} iso
 * @returns {Date | null}
 */
function parseDue(iso) {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/**
 * Late notice element when the reply-by date has passed, else null.
 * The due date counts as on time for the whole day.
 * @returns {HTMLElement | null}
 */
function lateNotice() {
  const due = parseDue(RSVP_BY);
  if (!due) return null;
  const endOfDay = new Date(due.getFullYear(), due.getMonth(), due.getDate() + 1);
  if (Date.now() < endOfDay.getTime()) return null;
  const when = due.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  return h('p', { class: 'notice', 'data-late': true }, [`Replies were due ${when}. You can still reply.`]);
}

/**
 * Short summary of an answer and party size, e.g. "Going, 3 people".
 * @param {string} answer
 * @param {number} size
 * @returns {string}
 */
function summary(answer, size) {
  const label = ANSWER_LABELS[answer] ?? answer;
  if (answer === 'cant') return label;
  return `${label}, ${size} ${size === 1 ? 'person' : 'people'}`;
}

/**
 * Mount the RSVP widget into an element.
 * @param {HTMLElement} el
 * @param {{ year: number }} options
 * @returns {Promise<void>}
 */
export async function mountRsvp(el, { year }) {
  let uid = 0;
  /** @param {string} base */
  const id = (base) => `rsvp-${base}-${++uid}`;

  el.replaceChildren(h('p', { class: 'hint' }, ['Loading...']));

  /** @type {SavedRsvp | null} */
  let saved = null;
  let checkFailed = false;
  try {
    saved = await rpc('get_my_rsvp', { p_year: year, p_token: deviceToken() });
  } catch {
    // Could not check for a saved reply. Show the form with a short notice;
    // sending updates the same row for this device anyway.
    checkFailed = true;
  }

  // No row comes back as null or as an object whose id is null.
  if (saved && saved.id != null) showSaved(saved, false);
  else showForm(null);
  if (checkFailed) {
    el.prepend(h('p', { class: 'notice', 'data-load-failed': true }, [
      "Couldn't check for an earlier reply. You can still send one.",
    ]));
  }

  /**
   * Saved reply view with Change reply.
   * @param {SavedRsvp} row
   * @param {boolean} justSent
   */
  function showSaved(row, justSent) {
    const late = lateNotice();
    const change = h('button', { type: 'button', class: 'btn btn-secondary' }, ['Change reply']);
    change.addEventListener('click', () => showForm(row));
    const lines = [
      h('p', { class: 'status', role: 'status' }, [justSent ? 'Thanks! Your reply is saved.' : 'You already replied.']),
      h('dl', { class: 'reply' }, [
        h('dt', {}, ['Name']),
        h('dd', { 'data-name': true }, [row.name]),
        h('dt', {}, ['Reply']),
        h('dd', { 'data-summary': true }, [summary(row.answer, row.party_size)]),
      ]),
    ];
    if (row.note) {
      lines[1].append(h('dt', {}, ['Note']), h('dd', { 'data-note': true }, [row.note]));
    }
    el.replaceChildren(...(late ? [late] : []), ...lines, change);
    if (justSent) change.focus();
  }

  /**
   * Reply form, prefilled when changing a saved reply.
   * @param {SavedRsvp | null} prev
   */
  function showForm(prev) {
    const form = /** @type {HTMLFormElement} */ (h('form', { class: 'form', novalidate: true }));

    /** @type {Record<string, HTMLElement>} */
    const errorEls = {};
    /** @type {Record<string, HTMLElement>} */
    const inputsFor = {};

    /**
     * @param {string} field
     * @returns {HTMLElement}
     */
    function errorSlot(field) {
      const e = h('p', { class: 'error', id: id(`${field}-error`), hidden: true });
      errorEls[field] = e;
      return e;
    }

    // Name
    const nameId = id('name');
    const name = /** @type {HTMLInputElement} */ (h('input', {
      id: nameId, name: 'name', type: 'text', class: 'input', maxlength: '80', autocomplete: 'name', required: true,
    }));
    name.value = prev?.name ?? '';
    inputsFor.name = name;
    const nameField = h('div', { class: 'field' }, [h('label', { for: nameId, class: 'label' }, ['Your name']), name, errorSlot('name')]);

    // Answer
    const answerName = id('answer');
    /** @type {HTMLInputElement[]} */
    const radios = [];
    const choices = h('div', { class: 'choices' });
    for (const [value, label] of Object.entries(ANSWER_LABELS)) {
      const r = /** @type {HTMLInputElement} */ (h('input', { type: 'radio', name: answerName, value }));
      r.checked = prev?.answer === value;
      radios.push(r);
      choices.append(h('label', { class: 'choice' }, [r, h('span', {}, [label])]));
    }
    const answerLegend = h('legend', { class: 'label' }, ['Are you coming?']);
    const answerField = h('fieldset', { class: 'field' }, [answerLegend, choices, errorSlot('answer')]);
    inputsFor.answer = answerField;

    // Party size
    const sizeId = id('size');
    const size = /** @type {HTMLInputElement} */ (h('input', {
      id: sizeId, name: 'party_size', type: 'number', class: 'input input-short', min: '1', max: '20', step: '1', inputmode: 'numeric',
    }));
    size.value = prev && prev.answer !== 'cant' ? String(prev.party_size) : '1';
    inputsFor.party_size = size;
    const sizeField = h('div', { class: 'field' }, [
      h('label', { for: sizeId, class: 'label' }, ['How many people, including you?']), size, errorSlot('party_size'),
    ]);

    // Note
    const noteId = id('note');
    const note = /** @type {HTMLTextAreaElement} */ (h('textarea', {
      id: noteId, name: 'note', class: 'input', rows: '3', maxlength: String(NOTE_MAX),
    }));
    note.value = prev?.note ?? '';
    inputsFor.note = note;
    const counter = h('p', { class: 'counter', 'aria-live': 'polite' });
    const updateCounter = () => { counter.textContent = `${note.value.length}/${NOTE_MAX}`; };
    note.addEventListener('input', updateCounter);
    updateCounter();
    const noteField = h('div', { class: 'field' }, [
      h('label', { for: noteId, class: 'label' }, ['Note (optional)']), note, counter, errorSlot('note'),
    ]);

    // Send, error area
    const send = /** @type {HTMLButtonElement} */ (h('button', { type: 'submit', class: 'btn btn-primary' }, ['Send']));
    const formError = h('div', { class: 'form-error', role: 'alert' });

    const selectedAnswer = () => radios.find((r) => r.checked)?.value ?? '';
    const syncSize = () => { sizeField.hidden = selectedAnswer() === 'cant'; };
    for (const r of radios) r.addEventListener('change', syncSize);
    syncSize();

    /** @param {Record<string, string>} errors */
    function showFieldErrors(errors) {
      let first = null;
      for (const [field, slot] of Object.entries(errorEls)) {
        const msg = errors[field];
        const input = inputsFor[field];
        slot.textContent = msg ?? '';
        slot.hidden = !msg;
        if (msg) {
          input.setAttribute('aria-invalid', 'true');
          input.setAttribute('aria-describedby', slot.id);
          if (!first) first = field;
        } else {
          input.removeAttribute('aria-invalid');
          input.removeAttribute('aria-describedby');
        }
      }
      if (first === 'answer') radios[0].focus();
      else if (first) inputsFor[first].focus();
    }

    /** @param {string} message */
    function showFormError(message) {
      const retry = h('button', { type: 'button', class: 'btn btn-secondary' }, ['Try again']);
      retry.addEventListener('click', () => { void submit(); });
      formError.replaceChildren(h('p', { class: 'error' }, [message]), retry);
    }

    let busy = false;
    async function submit() {
      if (busy) return;
      formError.replaceChildren();
      const answer = selectedAnswer();
      const input = {
        name: name.value,
        answer,
        party_size: answer === 'cant' ? 0 : (size.value.trim() === '' ? NaN : Number(size.value)),
        note: note.value,
      };
      const errors = validateRsvp(input);
      showFieldErrors(errors);
      if (Object.keys(errors).length) return;

      busy = true;
      send.disabled = true;
      send.textContent = 'Sending...';
      try {
        const row = await rpc('submit_rsvp', {
          p_year: year,
          p_name: input.name,
          p_answer: input.answer,
          p_party_size: input.party_size,
          p_note: input.note,
          p_token: deviceToken(),
        });
        showSaved(row, true);
      } catch (err) {
        const code = err instanceof ApiError ? err.code : '';
        const mapped = FIELD_CODES[code];
        if (mapped) {
          showFieldErrors({ [mapped[0]]: mapped[1] });
        } else if (err instanceof ApiError && err.kind === 'config') {
          showFormError("Replies aren't working right now. Please text [RSVP PHONE] instead.");
        } else if (err instanceof ApiError && err.kind === 'field') {
          showFormError('Something in the form looks off. Check it and try again.');
        } else {
          showFormError("Couldn't send your reply. Check your connection.");
        }
      } finally {
        busy = false;
        send.disabled = false;
        send.textContent = 'Send';
      }
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      void submit();
    });

    form.append(nameField, answerField, sizeField, noteField, formError, send);
    const late = lateNotice();
    el.replaceChildren(...(late ? [late] : []), form);
    if (prev) name.focus();
  }
}
