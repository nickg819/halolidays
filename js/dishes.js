// Guest food signup widget: list, empty state, Add a dish form,
// Edit and Remove on own rows, single-flight submit.
// Guest text is only ever set through textContent or form values.

import { rpc, ApiError } from './api.js';
import { deviceToken, myDishIds, rememberDish, forgetDish, newId } from './token.js';
import { validateDish } from './validate.js';

/**
 * @typedef {object} Dish
 * @property {string} id
 * @property {string} name
 * @property {string} dish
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
 * Message for a failed send.
 * @param {unknown} err
 * @returns {string}
 */
function failMessage(err) {
  if (err instanceof ApiError && err.kind === 'config') {
    return "Food signup isn't working right now. Please try later.";
  }
  if (err instanceof ApiError && err.kind === 'field') {
    return 'Something looks off. Check it and try again.';
  }
  return "Couldn't save. Check your connection.";
}

/** Server field error codes mapped to a field and a short message. */
/** @type {Record<string, [string, string]>} */
const FIELD_CODES = {
  invalid_name: ['name', 'Please add your first name.'],
  invalid_dish: ['dish', 'Enter a dish, up to 80 characters.'],
};

/**
 * Mount the dishes widget into an element.
 * @param {HTMLElement} el
 * @param {{ year: number }} options
 * @returns {Promise<void>}
 */
export async function mountDishes(el, { year }) {
  let uid = 0;
  /** @param {string} base */
  const id = (base) => `dish-${base}-${++uid}`;

  const notice = h('div', { class: 'list-notice', role: 'status' });
  const list = h('ul', { class: 'dish-list' });
  const empty = h('p', { class: 'hint', 'data-empty': true, hidden: true }, ['No dishes yet. Be the first.']);
  const loading = h('p', { class: 'hint' }, ['Loading dishes...']);

  // Add a dish
  const openAdd = h('button', { type: 'button', class: 'btn btn-primary' }, ['Add a dish']);
  const addForm = /** @type {HTMLFormElement} */ (h('form', { class: 'form', novalidate: true, hidden: true }));
  const nameId = id('name');
  const dishId = id('dish');
  const nameInput = /** @type {HTMLInputElement} */ (h('input', {
    id: nameId, name: 'name', type: 'text', class: 'input', maxlength: '40', autocomplete: 'given-name',
  }));
  const dishInput = /** @type {HTMLInputElement} */ (h('input', {
    id: dishId, name: 'dish', type: 'text', class: 'input', maxlength: '80', autocomplete: 'off',
  }));
  const nameErr = h('p', { class: 'error', id: id('name-error'), hidden: true });
  const dishErr = h('p', { class: 'error', id: id('dish-error'), hidden: true });
  const addError = h('div', { class: 'form-error', role: 'alert' });
  const addSend = /** @type {HTMLButtonElement} */ (h('button', { type: 'submit', class: 'btn btn-primary' }, ['Add']));
  const addCancel = h('button', { type: 'button', class: 'btn btn-secondary' }, ['Cancel']);
  addForm.append(
    h('div', { class: 'field' }, [h('label', { for: nameId, class: 'label' }, ['Your first name']), nameInput, nameErr]),
    h('div', { class: 'field' }, [h('label', { for: dishId, class: 'label' }, ['Dish']), dishInput, dishErr]),
    addError,
    h('div', { class: 'actions' }, [addSend, addCancel]),
  );

  el.replaceChildren(loading, notice, list, empty, openAdd, addForm);

  /** @type {Map<string, HTMLElement>} */
  const rows = new Map();

  const syncEmpty = () => { empty.hidden = rows.size > 0; };

  /**
   * Set or clear an inline field error.
   * @param {HTMLInputElement} input
   * @param {HTMLElement} slot
   * @param {string | undefined} msg
   */
  function setFieldError(input, slot, msg) {
    slot.textContent = msg ?? '';
    slot.hidden = !msg;
    if (msg) {
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', slot.id);
    } else {
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
    }
  }

  /**
   * Error message plus a Try again button.
   * @param {HTMLElement} box
   * @param {string} message
   * @param {() => void} retry
   */
  function showRetry(box, message, retry) {
    const btn = h('button', { type: 'button', class: 'btn btn-secondary' }, ['Try again']);
    btn.addEventListener('click', retry);
    box.replaceChildren(h('p', { class: 'error' }, [message]), btn);
  }

  /**
   * Read-only content of a row.
   * @param {HTMLElement} li
   * @param {Dish} d
   * @param {boolean} mine
   */
  function fillRow(li, d, mine) {
    const text = h('p', { class: 'dish-text' }, [
      h('strong', { 'data-name': true }, [d.name]),
      ' ',
      h('span', { 'data-dish': true }, [d.dish]),
    ]);
    li.replaceChildren(text);
    if (!mine) return;
    const edit = h('button', { type: 'button', class: 'btn btn-secondary btn-small' }, ['Edit']);
    const remove = h('button', { type: 'button', class: 'btn btn-secondary btn-small' }, ['Remove']);
    const rowError = h('div', { class: 'form-error', role: 'alert' });
    edit.addEventListener('click', () => editRow(li, d));
    let busy = false;
    const doRemove = async () => {
      if (busy) return;
      busy = true;
      remove.setAttribute('disabled', '');
      rowError.replaceChildren();
      try {
        await rpc('remove_dish', { p_id: d.id, p_token: deviceToken() });
        forgetDish(year, d.id);
        li.remove();
        rows.delete(d.id);
        syncEmpty();
        notice.textContent = 'Dish removed.';
      } catch (err) {
        if (err instanceof ApiError && err.kind === 'not_found') {
          await goneRefresh(d.id);
          return;
        }
        showRetry(rowError, failMessage(err), () => { void doRemove(); });
      } finally {
        busy = false;
        remove.removeAttribute('disabled');
      }
    };
    remove.addEventListener('click', () => { void doRemove(); });
    li.append(h('div', { class: 'actions' }, [edit, remove]), rowError);
  }

  /**
   * Inline edit form for an own row.
   * @param {HTMLElement} li
   * @param {Dish} d
   */
  function editRow(li, d) {
    const inputId = id('edit');
    const input = /** @type {HTMLInputElement} */ (h('input', {
      id: inputId, type: 'text', class: 'input', maxlength: '80', autocomplete: 'off',
    }));
    input.value = d.dish;
    const err = h('p', { class: 'error', id: id('edit-error'), hidden: true });
    const rowError = h('div', { class: 'form-error', role: 'alert' });
    const save = /** @type {HTMLButtonElement} */ (h('button', { type: 'submit', class: 'btn btn-primary btn-small' }, ['Save']));
    const cancel = h('button', { type: 'button', class: 'btn btn-secondary btn-small' }, ['Cancel']);
    const form = /** @type {HTMLFormElement} */ (h('form', { class: 'form', novalidate: true }, [
      h('div', { class: 'field' }, [
        h('label', { for: inputId, class: 'label' }, [`${d.name}'s dish`]), input, err,
      ]),
      rowError,
      h('div', { class: 'actions' }, [save, cancel]),
    ]));
    cancel.addEventListener('click', () => fillRow(li, d, true));

    let busy = false;
    const doSave = async () => {
      if (busy) return;
      rowError.replaceChildren();
      const errors = validateDish({ name: d.name, dish: input.value });
      setFieldError(input, err, errors.dish);
      if (errors.dish) { input.focus(); return; }
      busy = true;
      save.disabled = true;
      save.textContent = 'Saving...';
      try {
        const row = await rpc('update_dish', { p_id: d.id, p_dish: input.value, p_token: deviceToken() });
        fillRow(li, row, true);
        notice.textContent = 'Dish updated.';
      } catch (e) {
        if (e instanceof ApiError && e.kind === 'not_found') {
          await goneRefresh(d.id);
          return;
        }
        if (e instanceof ApiError && e.code === 'invalid_dish') {
          setFieldError(input, err, FIELD_CODES.invalid_dish[1]);
          input.focus();
        } else {
          showRetry(rowError, failMessage(e), () => { void doSave(); });
        }
      } finally {
        busy = false;
        save.disabled = false;
        save.textContent = 'Save';
      }
    };
    form.addEventListener('submit', (e) => { e.preventDefault(); void doSave(); });
    li.replaceChildren(form);
    input.focus();
  }

  /**
   * Add a row to the end of the list.
   * @param {Dish} d
   * @param {Set<string>} mine
   */
  function addRow(d, mine) {
    const li = h('li', { class: 'dish-row', 'data-id': d.id });
    fillRow(li, d, mine.has(d.id));
    rows.set(d.id, li);
    list.append(li);
  }

  /** Load the full list. */
  async function load() {
    notice.replaceChildren();
    try {
      /** @type {Dish[]} */
      const dishes = (await rpc('list_dishes', { p_year: year })) ?? [];
      const mine = new Set(myDishIds(year));
      rows.clear();
      list.replaceChildren();
      for (const d of dishes) addRow(d, mine);
      syncEmpty();
    } catch {
      showRetry(notice, "Couldn't load the dish list.", () => { void load(); });
    } finally {
      loading.remove();
    }
  }

  /**
   * A dish this device owned is gone (host removed it or the token changed).
   * @param {string} dishIdGone
   */
  async function goneRefresh(dishIdGone) {
    forgetDish(year, dishIdGone);
    await load();
    if (!notice.childElementCount) notice.textContent = "That dish isn't on the list anymore.";
  }

  // Add flow
  /** @type {string | null} Kept across failed sends so a retry can't double-add. */
  let pendingId = null;
  /** @type {string} Name and dish sent with pendingId. A change gets a new id. */
  let pendingText = '';
  let adding = false;

  openAdd.addEventListener('click', () => {
    addForm.hidden = false;
    openAdd.hidden = true;
    (nameInput.value ? dishInput : nameInput).focus();
  });
  addCancel.addEventListener('click', () => {
    addForm.hidden = true;
    openAdd.hidden = false;
    addError.replaceChildren();
    setFieldError(nameInput, nameErr, undefined);
    setFieldError(dishInput, dishErr, undefined);
    openAdd.focus();
  });

  async function submitAdd() {
    if (adding) return;
    addError.replaceChildren();
    const input = { name: nameInput.value, dish: dishInput.value };
    const errors = validateDish(input);
    setFieldError(nameInput, nameErr, errors.name);
    setFieldError(dishInput, dishErr, errors.dish);
    if (errors.name) { nameInput.focus(); return; }
    if (errors.dish) { dishInput.focus(); return; }

    adding = true;
    addSend.disabled = true;
    addSend.textContent = 'Adding...';
    // Same text: reuse the id so a retry of a send that did land can't double-add.
    // Changed text: a new id, so the change isn't lost to the earlier row.
    const text = JSON.stringify([input.name.trim(), input.dish.trim()]);
    if (!pendingId || text !== pendingText) pendingId = newId();
    pendingText = text;
    const sendId = pendingId;
    try {
      const row = await rpc('add_dish', {
        p_id: sendId, p_year: year, p_name: input.name, p_dish: input.dish, p_token: deviceToken(),
      });
      rememberDish(year, sendId);
      pendingId = null;
      const existing = rows.get(row.id);
      if (existing) fillRow(existing, row, true);
      else addRow(row, new Set([row.id]));
      syncEmpty();
      dishInput.value = '';
      addForm.hidden = true;
      openAdd.hidden = false;
      notice.textContent = 'Dish added.';
      openAdd.focus();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : '';
      const mapped = FIELD_CODES[code];
      if (mapped && mapped[0] === 'name') {
        setFieldError(nameInput, nameErr, mapped[1]);
        nameInput.focus();
      } else if (mapped) {
        setFieldError(dishInput, dishErr, mapped[1]);
        dishInput.focus();
      } else {
        showRetry(addError, failMessage(err), () => { void submitAdd(); });
      }
    } finally {
      adding = false;
      addSend.disabled = false;
      addSend.textContent = 'Add';
    }
  }

  addForm.addEventListener('submit', (e) => { e.preventDefault(); void submitAdd(); });

  await load();
}
