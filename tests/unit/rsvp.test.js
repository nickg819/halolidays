// Story 1 (guest RSVP) unit tests: mountRsvp against a stubbed fetch.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const cfg = vi.hoisted(() => ({ RSVP_BY: /** @type {string | null} */ (null) }));
vi.mock('../../js/config.js', () => ({
  SUPABASE_URL: 'https://proj.supabase.co',
  SUPABASE_KEY: 'k',
  get RSVP_BY() {
    return cfg.RSVP_BY;
  },
}));

import { setBase } from '../../js/api.js';
import { mountRsvp } from '../../js/rsvp.js';
import { deviceToken } from '../../js/token.js';

const flush = () => new Promise((r) => setTimeout(r, 0));

/**
 * Fake RPC backend keyed by device token, like the real functions.
 * @param {{ saved?: any, failSubmit?: number | 'throw' | null, getMy?: 'fail' | 'nullrow' }} [opts]
 */
function backend(opts = {}) {
  const db = {
    /** @type {Map<string, any>} */
    rows: new Map(),
    /** @type {Array<{ fn: string, body: any }>} */
    calls: [],
    /** @type {number | 'throw' | null} */
    failSubmit: opts.failSubmit ?? null,
    /** @type {{ code: string, message: string } | null} */
    submitError: null,
    /** @type {(() => void) | null} */
    hold: null,
  };
  const json = (s, b) => new Response(JSON.stringify(b), { status: s });
  const fetchMock = vi.fn(async (url, init) => {
    const fn = String(url).split('/rpc/')[1];
    const body = JSON.parse(init.body);
    db.calls.push({ fn, body });
    if (fn === 'get_my_rsvp') {
      if (opts.getMy === 'fail') throw new TypeError('offline');
      const row = db.rows.get(body.p_token) ?? opts.saved ?? null;
      if (!row && opts.getMy === 'nullrow') {
        return json(200, { id: null, year: null, name: null, answer: null, party_size: null, note: null });
      }
      return json(200, row);
    }
    if (fn === 'submit_rsvp') {
      if (db.hold) await new Promise((r) => (db.hold = r));
      if (db.failSubmit === 'throw') throw new TypeError('offline');
      if (typeof db.failSubmit === 'number') return new Response('{}', { status: db.failSubmit });
      if (db.submitError) return json(400, db.submitError);
      const prev = db.rows.get(body.p_token);
      const row = {
        id: prev?.id ?? `id-${db.rows.size + 1}`,
        year: body.p_year,
        name: body.p_name.trim(),
        answer: body.p_answer,
        party_size: body.p_answer === 'cant' ? 0 : body.p_party_size,
        note: body.p_note.trim(),
      };
      db.rows.set(body.p_token, row);
      return json(200, row);
    }
    return json(404, {});
  });
  return { db, fetchMock };
}

/** @type {HTMLElement} */
let el;

beforeEach(() => {
  localStorage.clear();
  cfg.RSVP_BY = null;
  document.body.replaceChildren();
  el = document.createElement('div');
  document.body.append(el);
  setBase('http://mock.test', 'k');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const q = (sel) => /** @type {HTMLElement} */ (el.querySelector(sel));
const nameIn = () => /** @type {HTMLInputElement} */ (q('input[name=name]'));
const sizeIn = () => /** @type {HTMLInputElement} */ (q('input[name=party_size]'));
const noteIn = () => /** @type {HTMLTextAreaElement} */ (q('textarea[name=note]'));
const radio = (v) => /** @type {HTMLInputElement} */ (q(`input[type=radio][value=${v}]`));
const errorFor = (field) => /** @type {HTMLElement} */ (q(`[id^="rsvp-${field}-error"]`));

/** @param {string} v */
function choose(v) {
  radio(v).checked = true;
  radio(v).dispatchEvent(new Event('change'));
}

function send() {
  q('form').dispatchEvent(new Event('submit', { cancelable: true }));
}

/** @param {string} label */
function button(label) {
  const b = [...el.querySelectorAll('button')].find((x) => x.textContent === label);
  if (!b) throw new Error(`no button "${label}" in: ${el.textContent}`);
  return /** @type {HTMLButtonElement} */ (b);
}

describe('mountRsvp', () => {
  it('S1.1 shows name, Going/Maybe/Can\'t go, party size 1 to 20 and an optional note', async () => {
    const { fetchMock } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountRsvp(el, { year: 2026 });
    expect(nameIn()).not.toBeNull();
    expect(nameIn().required).toBe(true);
    expect([...el.querySelectorAll('input[type=radio]')].map((r) => /** @type {HTMLInputElement} */ (r).value)).toEqual([
      'going',
      'maybe',
      'cant',
    ]);
    expect(el.textContent).toContain('Going');
    expect(el.textContent).toContain('Maybe');
    expect(el.textContent).toContain("Can't go");
    expect(sizeIn().min).toBe('1');
    expect(sizeIn().max).toBe('20');
    expect(el.textContent).toContain('Note (optional)');
    expect(button('Send')).toBeTruthy();
    // Labels are tied to inputs.
    expect(q(`label[for="${nameIn().id}"]`)).not.toBeNull();
    expect(q(`label[for="${sizeIn().id}"]`)).not.toBeNull();
  });

  it('S1.5 asks the server for this device and year (get_my_rsvp path)', async () => {
    const { fetchMock, db } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountRsvp(el, { year: 2026 });
    expect(db.calls[0].fn).toBe('get_my_rsvp');
    expect(db.calls[0].body.p_year).toBe(2026);
    expect(db.calls[0].body.p_token).toBe(deviceToken());
  });

  it('S1.2 a correct reply is saved for this year and the confirmation repeats answer and size', async () => {
    const { fetchMock, db } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountRsvp(el, { year: 2026 });
    nameIn().value = 'Ana';
    choose('going');
    sizeIn().value = '3';
    noteIn().value = 'No nuts please';
    send();
    await flush();
    const submit = db.calls.find((c) => c.fn === 'submit_rsvp');
    expect(submit?.body).toEqual({
      p_year: 2026,
      p_name: 'Ana',
      p_answer: 'going',
      p_party_size: 3,
      p_note: 'No nuts please',
      p_token: deviceToken(),
    });
    expect(el.textContent).toContain('Thanks! Your reply is saved.');
    expect(q('[data-summary]').textContent).toBe('Going, 3 people');
    expect(q('[data-name]').textContent).toBe('Ana');
    expect(q('[data-note]').textContent).toBe('No nuts please');
    expect(document.activeElement?.textContent).toBe('Change reply');
  });

  it('S1.2 Maybe with one person reads "1 person"', async () => {
    const { fetchMock } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountRsvp(el, { year: 2026 });
    nameIn().value = 'Ana';
    choose('maybe');
    sizeIn().value = '1';
    send();
    await flush();
    expect(q('[data-summary]').textContent).toBe('Maybe, 1 person');
    expect(q('[data-note]')).toBeNull();
  });

  it("S1.3 Can't go hides party size and saves 0", async () => {
    const { fetchMock, db } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountRsvp(el, { year: 2026 });
    const sizeField = /** @type {HTMLElement} */ (sizeIn().closest('.field'));
    expect(sizeField.hidden).toBe(false);
    choose('cant');
    expect(sizeField.hidden).toBe(true);
    choose('going');
    expect(sizeField.hidden).toBe(false);
    choose('cant');
    nameIn().value = 'Ana';
    sizeIn().value = '99';
    send();
    await flush();
    expect(db.calls.find((c) => c.fn === 'submit_rsvp')?.body.p_party_size).toBe(0);
    expect(q('[data-summary]').textContent).toBe("Can't go");
  });

  it('S1.4 empty required fields show short errors and nothing is sent', async () => {
    const { fetchMock, db } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountRsvp(el, { year: 2026 });
    send();
    await flush();
    expect(db.calls.some((c) => c.fn === 'submit_rsvp')).toBe(false);
    expect(errorFor('name').hidden).toBe(false);
    expect(errorFor('name').textContent).toBeTruthy();
    expect(errorFor('answer').hidden).toBe(false);
    expect(nameIn().getAttribute('aria-invalid')).toBe('true');
    expect(nameIn().getAttribute('aria-describedby')).toBe(errorFor('name').id);
    expect(document.activeElement).toBe(nameIn());
  });

  it('S1.4 out-of-range or blank party size shows an error and nothing is sent', async () => {
    const { fetchMock, db } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountRsvp(el, { year: 2026 });
    nameIn().value = 'Ana';
    choose('going');
    for (const v of ['0', '21', '', '2.5']) {
      sizeIn().value = v;
      send();
      await flush();
      expect(errorFor('party_size').hidden, v).toBe(false);
      expect(errorFor('name').hidden).toBe(true);
      expect(nameIn().hasAttribute('aria-invalid')).toBe(false);
    }
    expect(db.calls.some((c) => c.fn === 'submit_rsvp')).toBe(false);
  });

  it('S1.4 a missing answer focuses the first choice', async () => {
    const { fetchMock } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountRsvp(el, { year: 2026 });
    nameIn().value = 'Ana';
    send();
    expect(document.activeElement).toBe(radio('going'));
  });

  it('S1.4 server field errors are shown on the field', async () => {
    const { fetchMock, db } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountRsvp(el, { year: 2026 });
    nameIn().value = 'Ana';
    choose('going');
    db.submitError = { code: 'P0001', message: 'invalid_party_size' };
    send();
    await flush();
    expect(errorFor('party_size').textContent).toBe('Enter a number from 1 to 20.');
    db.submitError = { code: 'P0001', message: 'invalid_note' };
    send();
    await flush();
    expect(errorFor('note').textContent).toBe('Use up to 300 characters.');
    db.submitError = { code: '23514', message: 'check' };
    send();
    await flush();
    expect(q('.form-error').textContent).toMatch(/looks off/);
  });

  it('S1.5 a saved reply shows with Change reply instead of a blank form', async () => {
    const { fetchMock } = backend({
      saved: { id: 'r1', name: 'Ana', answer: 'going', party_size: 2, note: '' },
    });
    vi.stubGlobal('fetch', fetchMock);
    await mountRsvp(el, { year: 2026 });
    expect(q('form')).toBeNull();
    expect(el.textContent).toContain('You already replied.');
    expect(q('[data-summary]').textContent).toBe('Going, 2 people');
    expect(button('Change reply')).toBeTruthy();
  });

  it('S1.5 / v2 item 3: a row whose id is null counts as no reply', async () => {
    const { fetchMock } = backend({ getMy: 'nullrow' });
    vi.stubGlobal('fetch', fetchMock);
    await mountRsvp(el, { year: 2026 });
    expect(q('form')).not.toBeNull();
    expect(el.textContent).not.toContain('You already replied.');
  });

  it('S1.5 if the saved-reply check fails, the form still shows with a short notice', async () => {
    const { fetchMock } = backend({ getMy: 'fail' });
    vi.stubGlobal('fetch', fetchMock);
    await mountRsvp(el, { year: 2026 });
    expect(q('form')).not.toBeNull();
    expect(q('[data-load-failed]').textContent).toBe("Couldn't check for an earlier reply. You can still send one.");
  });

  it('S1.5 no load notice when the saved-reply check works', async () => {
    const { fetchMock } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountRsvp(el, { year: 2026 });
    expect(q('[data-load-failed]')).toBeNull();
  });

  it('S1.6 Change reply prefills the form and sending updates the same row', async () => {
    const { fetchMock, db } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountRsvp(el, { year: 2026 });
    nameIn().value = 'Ana';
    choose('going');
    sizeIn().value = '3';
    noteIn().value = 'hi';
    send();
    await flush();
    button('Change reply').click();
    expect(nameIn().value).toBe('Ana');
    expect(radio('going').checked).toBe(true);
    expect(sizeIn().value).toBe('3');
    expect(noteIn().value).toBe('hi');
    expect(document.activeElement).toBe(nameIn());
    choose('maybe');
    sizeIn().value = '2';
    send();
    await flush();
    const submits = db.calls.filter((c) => c.fn === 'submit_rsvp');
    expect(submits).toHaveLength(2);
    expect(submits[0].body.p_token).toBe(submits[1].body.p_token);
    expect(db.rows.size).toBe(1);
    expect(q('[data-summary]').textContent).toBe('Maybe, 2 people');
  });

  it("S1.6 changing a Can't go reply starts party size at 1", async () => {
    const { fetchMock } = backend({ saved: { id: 'r', name: 'Ana', answer: 'cant', party_size: 0, note: '' } });
    vi.stubGlobal('fetch', fetchMock);
    await mountRsvp(el, { year: 2026 });
    button('Change reply').click();
    expect(radio('cant').checked).toBe(true);
    expect(sizeIn().value).toBe('1');
    expect(/** @type {HTMLElement} */ (sizeIn().closest('.field')).hidden).toBe(true);
  });

  it('S1.7 a server error shows Try again and keeps the typed answers; retry saves', async () => {
    const { fetchMock, db } = backend({ failSubmit: 500 });
    vi.stubGlobal('fetch', fetchMock);
    await mountRsvp(el, { year: 2026 });
    nameIn().value = 'Ana';
    choose('going');
    sizeIn().value = '4';
    noteIn().value = 'late';
    send();
    await flush();
    expect(q('.form-error').textContent).toContain("Couldn't send your reply.");
    expect(nameIn().value).toBe('Ana');
    expect(radio('going').checked).toBe(true);
    expect(sizeIn().value).toBe('4');
    expect(noteIn().value).toBe('late');
    expect(button('Send').disabled).toBe(false);
    db.failSubmit = null;
    button('Try again').click();
    await flush();
    expect(q('[data-summary]').textContent).toBe('Going, 4 people');
  });

  it('S1.7 offline (fetch rejects) shows the same retryable error', async () => {
    const { fetchMock } = backend({ failSubmit: 'throw' });
    vi.stubGlobal('fetch', fetchMock);
    await mountRsvp(el, { year: 2026 });
    nameIn().value = 'Ana';
    choose('cant');
    send();
    await flush();
    expect(button('Try again')).toBeTruthy();
    expect(nameIn().value).toBe('Ana');
  });

  it('S1.7 a config error (wrong URL or key) tells the guest to text instead', async () => {
    const { fetchMock } = backend({ failSubmit: 404 });
    vi.stubGlobal('fetch', fetchMock);
    await mountRsvp(el, { year: 2026 });
    nameIn().value = 'Ana';
    choose('cant');
    send();
    await flush();
    expect(q('.form-error').textContent).toContain('[RSVP PHONE]');
  });

  it('S1 edge: double tap on Send saves one reply (single flight)', async () => {
    const { fetchMock, db } = backend();
    db.hold = () => {};
    vi.stubGlobal('fetch', fetchMock);
    await mountRsvp(el, { year: 2026 });
    nameIn().value = 'Ana';
    choose('going');
    sizeIn().value = '2';
    send();
    send();
    send();
    await flush();
    expect(button('Sending...').disabled).toBe(true);
    expect(db.calls.filter((c) => c.fn === 'submit_rsvp')).toHaveLength(1);
    /** @type {() => void} */ (db.hold)();
    await flush();
    expect(db.rows.size).toBe(1);
    expect(el.textContent).toContain('Thanks!');
  });

  it('S1 edge: note has a 300 character cap with a live counter', async () => {
    const { fetchMock } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountRsvp(el, { year: 2026 });
    expect(noteIn().maxLength).toBe(300);
    const counter = q('.counter');
    expect(counter.textContent).toBe('0/300');
    noteIn().value = 'x'.repeat(42);
    noteIn().dispatchEvent(new Event('input'));
    expect(counter.textContent).toBe('42/300');
  });

  it('S1 edge: names with accents, apostrophes and emoji are sent and shown as typed, as text', async () => {
    const { fetchMock, db } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountRsvp(el, { year: 2026 });
    const name = "Zoë O'Brien 🎄 <b>x</b>";
    nameIn().value = name;
    choose('cant');
    send();
    await flush();
    expect(db.calls.find((c) => c.fn === 'submit_rsvp')?.body.p_name).toBe(name);
    expect(q('[data-name]').textContent).toBe(name);
    expect(el.querySelector('b')).toBeNull();
  });

  it('S1.8 after the reply-by date the form still works and says replies were due', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 20, 9, 0), toFake: ['Date'] });
    cfg.RSVP_BY = '2026-12-15';
    const { fetchMock } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountRsvp(el, { year: 2026 });
    expect(q('[data-late]').textContent).toBe('Replies were due December 15, 2026. You can still reply.');
    expect(q('form')).not.toBeNull();
    nameIn().value = 'Ana';
    choose('going');
    sizeIn().value = '2';
    send();
    await flush();
    expect(el.textContent).toContain('Thanks! Your reply is saved.');
    expect(q('[data-late]')).not.toBeNull();
  });

  it('S1.8 on or before the due date there is no late notice; a malformed date is ignored', async () => {
    const { fetchMock } = backend();
    vi.stubGlobal('fetch', fetchMock);
    vi.useFakeTimers({ now: new Date(2026, 11, 15, 23, 59), toFake: ['Date'] });
    cfg.RSVP_BY = '2026-12-15';
    await mountRsvp(el, { year: 2026 });
    expect(q('[data-late]')).toBeNull();
    cfg.RSVP_BY = 'Dec 15';
    vi.setSystemTime(new Date(2027, 0, 30));
    await mountRsvp(el, { year: 2026 });
    expect(q('[data-late]')).toBeNull();
  });
});
