// Story 2 (food signup) unit tests: mountDishes against a stubbed fetch.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { setBase } from '../../js/api.js';
import { mountDishes } from '../../js/dishes.js';
import { deviceToken, myDishIds, rememberDish } from '../../js/token.js';

const flush = () => new Promise((r) => setTimeout(r, 0));

/**
 * Fake RPC backend with the same rules as the SQL functions.
 * @param {any[]} [seed]
 */
function backend(seed = []) {
  const db = {
    /** @type {Array<any>} */
    dishes: seed.map((d) => ({ year: 2026, token: 'other', ...d })),
    /** @type {Array<{ fn: string, body: any }>} */
    calls: [],
    /** @type {Record<string, number | 'throw' | { code: string, message: string }>} */
    fail: {},
    /** @type {(() => void) | null} */
    hold: null,
  };
  const json = (s, b) => new Response(JSON.stringify(b), { status: s });
  const pub = (row) => {
    const d = { ...row };
    delete d.token;
    return d;
  };
  const fetchMock = vi.fn(async (url, init) => {
    const fn = String(url).split('/rpc/')[1];
    const b = JSON.parse(init.body);
    db.calls.push({ fn, body: b });
    if (db.hold && fn === 'add_dish') await new Promise((r) => (db.hold = r));
    const f = db.fail[fn];
    if (f !== undefined) {
      delete db.fail[fn];
      if (f === 'throw') throw new TypeError('offline');
      if (typeof f === 'number') return json(f, {});
      return json(400, f);
    }
    switch (fn) {
      case 'list_dishes':
        return json(200, db.dishes.filter((d) => d.year === b.p_year).map(pub));
      case 'add_dish': {
        let row = db.dishes.find((d) => d.id === b.p_id);
        if (!row) {
          row = { id: b.p_id, year: b.p_year, name: b.p_name.trim(), dish: b.p_dish.trim(), token: b.p_token };
          db.dishes.push(row);
        }
        if (row.token !== b.p_token) return json(400, { code: 'P0001', message: 'not_found' });
        return json(200, pub(row));
      }
      case 'update_dish': {
        const row = db.dishes.find((d) => d.id === b.p_id && d.token === b.p_token);
        if (!row) return json(400, { code: 'P0001', message: 'not_found' });
        row.dish = b.p_dish.trim();
        return json(200, pub(row));
      }
      case 'remove_dish': {
        const i = db.dishes.findIndex((d) => d.id === b.p_id && d.token === b.p_token);
        if (i < 0) return json(400, { code: 'P0001', message: 'not_found' });
        db.dishes.splice(i, 1);
        return json(200, { removed: true });
      }
      default:
        return json(404, {});
    }
  });
  return { db, fetchMock };
}

/** @type {HTMLElement} */
let el;

beforeEach(() => {
  localStorage.clear();
  document.body.replaceChildren();
  el = document.createElement('div');
  document.body.append(el);
  setBase('http://mock.test', 'k');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const q = (sel, root = el) => /** @type {HTMLElement} */ (root.querySelector(sel));
const nameIn = () => /** @type {HTMLInputElement} */ (q('input[name=name]'));
const dishIn = () => /** @type {HTMLInputElement} */ (q('input[name=dish]'));
const rowsText = () =>
  [...el.querySelectorAll('.dish-row .dish-text')].map((p) => p.textContent);

/** @param {string} label @param {ParentNode} [root] */
function button(label, root = el) {
  const b = [...root.querySelectorAll('button')].find((x) => x.textContent === label);
  if (!b) throw new Error(`no button "${label}" in: ${el.textContent}`);
  return /** @type {HTMLButtonElement} */ (b);
}

function submitAdd() {
  q('form').dispatchEvent(new Event('submit', { cancelable: true }));
}

/** @param {string} name @param {string} dish */
async function addDish(name, dish) {
  button('Add a dish').click();
  nameIn().value = name;
  dishIn().value = dish;
  submitAdd();
  await flush();
}

describe('mountDishes', () => {
  it('S2.1 lists every dish for the year with the first name, oldest first, newest last', async () => {
    const { fetchMock, db } = backend([
      { id: 'a', name: 'Ana', dish: 'Tamales' },
      { id: 'b', name: 'Bo', dish: 'Pie' },
      { id: 'c', name: 'Cy', dish: 'Old dish', year: 2027 },
    ]);
    vi.stubGlobal('fetch', fetchMock);
    await mountDishes(el, { year: 2026 });
    expect(db.calls[0]).toEqual({ fn: 'list_dishes', body: { p_year: 2026 } });
    expect(rowsText()).toEqual(['Ana Tamales', 'Bo Pie']);
    expect(q('[data-empty]').hidden).toBe(true);
    expect(el.textContent).not.toContain('Loading');
  });

  it('S2.5 empty list says "No dishes yet. Be the first."', async () => {
    const { fetchMock } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountDishes(el, { year: 2026 });
    expect(q('[data-empty]').hidden).toBe(false);
    expect(q('[data-empty]').textContent).toBe('No dishes yet. Be the first.');
  });

  it('S2.5 a null list body is treated as empty', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('null', { status: 200 })));
    await mountDishes(el, { year: 2026 });
    expect(q('[data-empty]').hidden).toBe(false);
  });

  it('S2.2 / S2.6 Add a dish saves it (no RSVP needed) and it appears right away', async () => {
    const { fetchMock, db } = backend([{ id: 'a', name: 'Ana', dish: 'Tamales' }]);
    vi.stubGlobal('fetch', fetchMock);
    await mountDishes(el, { year: 2026 });
    expect(q('form').hidden).toBe(true);
    button('Add a dish').click();
    expect(q('form').hidden).toBe(false);
    expect(document.activeElement).toBe(nameIn());
    nameIn().value = 'Bo';
    dishIn().value = ' Flan ';
    submitAdd();
    await flush();
    const add = db.calls.find((c) => c.fn === 'add_dish');
    expect(add?.body).toMatchObject({ p_year: 2026, p_name: 'Bo', p_dish: ' Flan ', p_token: deviceToken() });
    expect(add?.body.p_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(db.calls.some((c) => c.fn === 'submit_rsvp' || c.fn === 'get_my_rsvp')).toBe(false);
    expect(rowsText()).toEqual(['Ana Tamales', 'Bo Flan']);
    expect(q('form').hidden).toBe(true);
    expect(q('.list-notice').textContent).toBe('Dish added.');
    expect(myDishIds(2026)).toContain(add?.body.p_id);
    // Name is kept for the next dish; focus goes to the dish field.
    button('Add a dish').click();
    expect(nameIn().value).toBe('Bo');
    expect(dishIn().value).toBe('');
    expect(document.activeElement).toBe(dishIn());
  });

  it('S2 edges: the same guest can add several dishes; duplicate dish text is allowed', async () => {
    const { fetchMock, db } = backend([{ id: 'a', name: 'Ana', dish: 'Pie' }]);
    vi.stubGlobal('fetch', fetchMock);
    await mountDishes(el, { year: 2026 });
    await addDish('Bo', 'Pie');
    await addDish('Bo', 'Salad');
    expect(rowsText()).toEqual(['Ana Pie', 'Bo Pie', 'Bo Salad']);
    const ids = db.calls.filter((c) => c.fn === 'add_dish').map((c) => c.body.p_id);
    expect(new Set(ids).size).toBe(2);
  });

  it('S2 edge: empty or over-80 dish and empty name are blocked with short errors', async () => {
    const { fetchMock, db } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountDishes(el, { year: 2026 });
    await addDish('', '');
    expect(q('[id^="dish-name-error"]').hidden).toBe(false);
    expect(q('[id^="dish-dish-error"]').hidden).toBe(false);
    expect(document.activeElement).toBe(nameIn());
    nameIn().value = 'Bo';
    dishIn().value = 'x'.repeat(81);
    submitAdd();
    await flush();
    expect(q('[id^="dish-name-error"]').hidden).toBe(true);
    expect(q('[id^="dish-dish-error"]').textContent).toBe('Use up to 80 characters.');
    expect(dishIn().getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(dishIn());
    expect(db.calls.some((c) => c.fn === 'add_dish')).toBe(false);
    expect(dishIn().maxLength).toBe(80);
  });

  it('S2 edge: server field errors land on the right field', async () => {
    const { fetchMock, db } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountDishes(el, { year: 2026 });
    db.fail.add_dish = { code: 'P0001', message: 'invalid_name' };
    await addDish('Bo', 'Pie');
    expect(q('[id^="dish-name-error"]').textContent).toBe('Please add your first name.');
    db.fail.add_dish = { code: 'P0001', message: 'invalid_dish' };
    submitAdd();
    await flush();
    expect(q('[id^="dish-dish-error"]').textContent).toBe('Enter a dish, up to 80 characters.');
  });

  it('Cancel closes the add form and clears errors', async () => {
    const { fetchMock } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountDishes(el, { year: 2026 });
    await addDish('', '');
    button('Cancel').click();
    expect(q('form').hidden).toBe(true);
    expect(q('[id^="dish-name-error"]').hidden).toBe(true);
    expect(document.activeElement?.textContent).toBe('Add a dish');
  });

  it('S2.4 a failed save shows Try again and keeps the typed dish; retry reuses the id', async () => {
    const { fetchMock, db } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountDishes(el, { year: 2026 });
    db.fail.add_dish = 500;
    await addDish('Bo', 'Flan');
    expect(q('.form-error').textContent).toContain("Couldn't save.");
    expect(nameIn().value).toBe('Bo');
    expect(dishIn().value).toBe('Flan');
    expect(button('Add').disabled).toBe(false);
    button('Try again').click();
    await flush();
    const ids = db.calls.filter((c) => c.fn === 'add_dish').map((c) => c.body.p_id);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
    expect(rowsText()).toEqual(['Bo Flan']);
  });

  it('S2.4 a retry after the text changed gets a new id', async () => {
    const { fetchMock, db } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountDishes(el, { year: 2026 });
    // The first send lands on the server but the reply is lost.
    const realFetch = fetchMock.getMockImplementation();
    fetchMock.mockImplementationOnce(async (url, init) => {
      await realFetch?.(url, init);
      throw new TypeError('offline');
    });
    await addDish('Bo', 'Flan');
    expect(button('Try again')).toBeTruthy();
    dishIn().value = 'Churros';
    submitAdd();
    await flush();
    const ids = db.calls.filter((c) => c.fn === 'add_dish').map((c) => c.body.p_id);
    expect(ids).toHaveLength(2);
    expect(ids[0]).not.toBe(ids[1]);
    expect(rowsText()).toContain('Bo Churros');
  });

  it('S2.4 a retry with only whitespace changes keeps the id', async () => {
    const { fetchMock, db } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountDishes(el, { year: 2026 });
    db.fail.add_dish = 'throw';
    await addDish('Bo', 'Flan');
    dishIn().value = ' Flan ';
    submitAdd();
    await flush();
    const ids = db.calls.filter((c) => c.fn === 'add_dish').map((c) => c.body.p_id);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
  });

  it('S2.4 offline and config errors give a message with Try again', async () => {
    const { fetchMock, db } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountDishes(el, { year: 2026 });
    db.fail.add_dish = 'throw';
    await addDish('Bo', 'Flan');
    expect(q('.form-error').textContent).toContain("Couldn't save. Check your connection.");
    db.fail.add_dish = 404;
    submitAdd();
    await flush();
    expect(q('.form-error').textContent).toContain("Food signup isn't working right now.");
    db.fail.add_dish = { code: '23514', message: 'x' };
    submitAdd();
    await flush();
    expect(q('.form-error').textContent).toContain('Something looks off.');
  });

  it('S2 edge: double tap on send saves one dish (single flight)', async () => {
    const { fetchMock, db } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountDishes(el, { year: 2026 });
    db.hold = () => {};
    button('Add a dish').click();
    nameIn().value = 'Bo';
    dishIn().value = 'Flan';
    submitAdd();
    submitAdd();
    await flush();
    expect(button('Adding...').disabled).toBe(true);
    expect(db.calls.filter((c) => c.fn === 'add_dish')).toHaveLength(1);
    const release = /** @type {() => void} */ (db.hold);
    db.hold = null;
    release();
    await flush();
    expect(rowsText()).toEqual(['Bo Flan']);
  });

  it('S2.3 my dishes show Edit and Remove; dishes from others do not', async () => {
    const { fetchMock } = backend([{ id: 'a', name: 'Ana', dish: 'Tamales' }]);
    vi.stubGlobal('fetch', fetchMock);
    await mountDishes(el, { year: 2026 });
    await addDish('Bo', 'Flan');
    const [other, mine] = [...el.querySelectorAll('.dish-row')];
    expect([...other.querySelectorAll('button')]).toHaveLength(0);
    expect([...mine.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Edit', 'Remove']);
  });

  it('S2.3 own dishes are recognised after a reload from this device', async () => {
    const { fetchMock } = backend([
      { id: 'a', name: 'Ana', dish: 'Tamales' },
      { id: 'b', name: 'Bo', dish: 'Pie', token: deviceToken() },
    ]);
    rememberDish(2026, 'b');
    vi.stubGlobal('fetch', fetchMock);
    await mountDishes(el, { year: 2026 });
    expect(q('.dish-row[data-id="a"] button')).toBeNull();
    expect(q('.dish-row[data-id="b"] button')?.textContent).toBe('Edit');
  });

  it('S2.3 Edit changes the dish text', async () => {
    const { fetchMock, db } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountDishes(el, { year: 2026 });
    await addDish('Bo', 'Flan');
    const li = q('.dish-row');
    button('Edit', li).click();
    const input = /** @type {HTMLInputElement} */ (q('input', li));
    expect(input.value).toBe('Flan');
    expect(document.activeElement).toBe(input);
    expect(li.textContent).toContain("Bo's dish");
    input.value = '';
    q('form', li).dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(q('.error', li).hidden).toBe(false);
    expect(db.calls.some((c) => c.fn === 'update_dish')).toBe(false);
    input.value = 'Caramel flan';
    q('form', li).dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(db.calls.find((c) => c.fn === 'update_dish')?.body).toMatchObject({ p_dish: 'Caramel flan', p_token: deviceToken() });
    expect(rowsText()).toEqual(['Bo Caramel flan']);
    expect(q('.list-notice').textContent).toBe('Dish updated.');
  });

  it('S2.3 Edit Cancel restores the row; edit failures show retry or a field error', async () => {
    const { fetchMock, db } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountDishes(el, { year: 2026 });
    await addDish('Bo', 'Flan');
    const li = q('.dish-row');
    button('Edit', li).click();
    button('Cancel', li).click();
    expect(rowsText()).toEqual(['Bo Flan']);
    button('Edit', li).click();
    db.fail.update_dish = 500;
    q('form', li).dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(li.textContent).toContain("Couldn't save.");
    db.fail.update_dish = { code: 'P0001', message: 'invalid_dish' };
    button('Try again', li).click();
    await flush();
    expect(q('.error', li).textContent).toBe('Enter a dish, up to 80 characters.');
  });

  it('S2.3 Remove takes my dish off the list', async () => {
    const { fetchMock, db } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountDishes(el, { year: 2026 });
    await addDish('Bo', 'Flan');
    const id = q('.dish-row').dataset.id;
    button('Remove').click();
    await flush();
    expect(db.calls.find((c) => c.fn === 'remove_dish')?.body).toEqual({ p_id: id, p_token: deviceToken() });
    expect(rowsText()).toEqual([]);
    expect(q('[data-empty]').hidden).toBe(false);
    expect(myDishIds(2026)).not.toContain(id);
    expect(q('.list-notice').textContent).toBe('Dish removed.');
  });

  it('S2.3 remove failure shows Try again on the row', async () => {
    const { fetchMock, db } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountDishes(el, { year: 2026 });
    await addDish('Bo', 'Flan');
    db.fail.remove_dish = 503;
    button('Remove').click();
    await flush();
    expect(q('.dish-row').textContent).toContain("Couldn't save.");
    button('Try again').click();
    await flush();
    expect(rowsText()).toEqual([]);
  });

  it('S2.3 / S3.5: a dish the host removed refreshes the list with a notice (not_found)', async () => {
    const { fetchMock, db } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountDishes(el, { year: 2026 });
    await addDish('Bo', 'Flan');
    await addDish('Bo', 'Salad');
    db.dishes = db.dishes.filter((d) => d.dish !== 'Flan');
    button('Remove', q('.dish-row')).click();
    await flush();
    await flush();
    expect(rowsText()).toEqual(['Bo Salad']);
    expect(q('.list-notice').textContent).toBe("That dish isn't on the list anymore.");
    db.dishes = [];
    const li = q('.dish-row');
    button('Edit', li).click();
    q('form', li).dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    await flush();
    expect(rowsText()).toEqual([]);
    const added = db.calls.filter((c) => c.fn === 'add_dish').map((c) => c.body.p_id);
    for (const id of added) expect(myDishIds(2026)).not.toContain(id);
  });

  it('S2 edge: dishes added by other guests cannot be changed even by calling the API with my token', async () => {
    const { fetchMock, db } = backend([{ id: 'a', name: 'Ana', dish: 'Tamales' }]);
    vi.stubGlobal('fetch', fetchMock);
    rememberDish(2026, 'a'); // pretend this device claims it
    await mountDishes(el, { year: 2026 });
    button('Remove').click();
    await flush();
    await flush();
    expect(db.dishes).toHaveLength(1);
    expect(q('.list-notice').textContent).toBe("That dish isn't on the list anymore.");
    expect(q('.dish-row button')).toBeNull();
  });

  it('a failed list load shows Try again, which reloads', async () => {
    const { fetchMock, db } = backend([{ id: 'a', name: 'Ana', dish: 'Tamales' }]);
    db.fail.list_dishes = 500;
    vi.stubGlobal('fetch', fetchMock);
    await mountDishes(el, { year: 2026 });
    expect(q('.list-notice').textContent).toContain("Couldn't load the dish list.");
    button('Try again').click();
    await flush();
    expect(rowsText()).toEqual(['Ana Tamales']);
  });

  it('guest text renders as text, never HTML', async () => {
    const { fetchMock } = backend([{ id: 'a', name: '<i>Ana</i>', dish: '<img src=x onerror=alert(1)>' }]);
    vi.stubGlobal('fetch', fetchMock);
    await mountDishes(el, { year: 2026 });
    expect(el.querySelector('img, i')).toBeNull();
    expect(rowsText()[0]).toContain('<img src=x');
  });
});
