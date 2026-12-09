// Story 3 (host) unit tests: totals math, CSV builder, and the mounted dashboard against a stubbed fetch.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { setBase } from '../../js/api.js';
import {
  totals,
  csvCell,
  toCsv,
  formatTime,
  formatCsvTime,
  rsvpsCsv,
  dishesCsv,
  mountHost,
} from '../../js/host.js';

describe('totals (S3.2)', () => {
  it('sums people going and maybe, counts households that cannot go', () => {
    expect(
      totals([
        { answer: 'going', party_size: 3 },
        { answer: 'going', party_size: 2 },
        { answer: 'maybe', party_size: 4 },
        { answer: 'cant', party_size: 0 },
        { answer: 'cant', party_size: 0 },
        { answer: 'other', party_size: 9 },
      ]),
    ).toEqual({ going: 5, maybe: 4, cant: 2 });
  });

  it('is all zero with no replies (S3 edge)', () => {
    expect(totals([])).toEqual({ going: 0, maybe: 0, cant: 0 });
  });

  it('treats a missing party size as 0', () => {
    // @ts-expect-error bad data
    expect(totals([{ answer: 'going', party_size: null }])).toEqual({ going: 0, maybe: 0, cant: 0 });
  });
});

describe('CSV builder (S3.6)', () => {
  it('quotes commas, quotes and newlines (RFC 4180)', () => {
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line1\nline2')).toBe('"line1\nline2"');
    expect(csvCell('cr\r')).toBe('"cr\r"');
    expect(csvCell(' padded ')).toBe('" padded "');
  });

  it('escapes formula prefixes = + - @ (and tab) with a leading apostrophe', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('-2')).toBe("'-2");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('\tcmd')).toBe("'\tcmd");
  });

  it('leaves numbers alone and blanks null/undefined', () => {
    expect(csvCell(-3)).toBe('-3');
    expect(csvCell(0)).toBe('0');
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
  });

  it('keeps emoji and accents as typed', () => {
    expect(csvCell("Zoë O'Brien 🎄")).toBe("Zoë O'Brien 🎄");
  });

  it('builds header plus rows with CRLF line endings', () => {
    const csv = toCsv([{ a: 1, b: 'x,y' }, { a: 2 }], [
      { key: 'a', label: 'A' },
      { key: 'b', label: 'B' },
    ]);
    expect(csv).toBe('A,B\r\n1,"x,y"\r\n2,\r\n');
  });

  it('rsvpsCsv labels answers and formats Pacific times', () => {
    const csv = rsvpsCsv([
      {
        id: '1',
        name: 'Ana',
        answer: 'cant',
        party_size: 0,
        note: '=bad',
        created_at: '2026-12-09T22:05:00Z',
        updated_at: '2026-12-10T08:30:00Z',
      },
    ]);
    const [head, row] = csv.trim().split('\r\n');
    expect(head).toBe('Name,Answer,Party size,Note,Replied (Pacific),Last changed (Pacific)');
    expect(row).toBe(`Ana,Can't go,0,'=bad,2026-12-09 14:05,2026-12-10 00:30`);
  });

  it('dishesCsv has name, dish and times', () => {
    const csv = dishesCsv([
      { id: '1', name: 'Bo', dish: 'Pie, apple', created_at: '2026-12-09T22:05:00Z', updated_at: 'nope' },
    ]);
    expect(csv).toBe('Name,Dish,Added (Pacific),Last changed (Pacific)\r\nBo,"Pie, apple",2026-12-09 14:05,\r\n');
  });

  it('formatTime shows short Los Angeles time and blanks bad input', () => {
    expect(formatTime('2026-12-09T22:05:00Z')).toBe('Dec 9, 2:05 PM');
    expect(formatTime('garbage')).toBe('');
    expect(formatCsvTime('garbage')).toBe('');
  });
});

// ---------------------------------------------------------------------------
// Mounted dashboard
// ---------------------------------------------------------------------------

const HOST_ID = '00000000-0000-4000-8000-000000000001';

/**
 * Tiny in-memory backend for host REST calls.
 * @param {{ host?: boolean, rsvps?: any[], dishes?: any[] }} [opts]
 */
function backend(opts = {}) {
  const db = {
    host: opts.host ?? true,
    rsvps: opts.rsvps ?? [],
    dishes: opts.dishes ?? [],
    /** @type {Array<{ method: string, url: string, auth?: string, body?: any }>} */
    calls: [],
    /** @type {Array<(call: any) => Response | undefined>} */
    overrides: [],
    validTokens: new Set(['test-host']),
  };
  const fetchMock = vi.fn(async (url, init = {}) => {
    const u = new URL(String(url));
    const call = {
      method: init.method ?? 'GET',
      url: u.pathname + u.search,
      auth: init.headers?.Authorization,
      body: init.body ? JSON.parse(init.body) : undefined,
    };
    db.calls.push(call);
    for (const o of db.overrides) {
      const r = o(call);
      if (r) return r;
    }
    const json = (s, b) => new Response(b === undefined ? null : JSON.stringify(b), { status: s });
    if (u.pathname.startsWith('/auth/v1/')) {
      if (u.pathname === '/auth/v1/token') {
        return call.body.refresh_token === 'good-refresh'
          ? json(200, { access_token: 'test-host', refresh_token: 'good-refresh', expires_in: 3600 })
          : json(400, { error_code: 'refresh_token_not_found' });
      }
      return json(u.pathname === '/auth/v1/logout' ? 204 : 200, u.pathname === '/auth/v1/logout' ? undefined : {});
    }
    const token = (call.auth ?? '').replace('Bearer ', '');
    if (!db.validTokens.has(token)) return json(401, { code: 'PGRST301' });
    const table = u.pathname.replace('/rest/v1/', '');
    const id = u.searchParams.get('id')?.replace('eq.', '');
    if (call.method === 'GET') {
      if (table === 'hosts') return json(200, db.host ? [{ user_id: HOST_ID }] : []);
      const year = Number(u.searchParams.get('year')?.replace('eq.', ''));
      const rows = db.host ? db[table].filter((r) => r.year === year) : [];
      return json(200, rows);
    }
    if (call.method === 'DELETE') {
      db[table] = db[table].filter((r) => r.id !== id);
      return json(204);
    }
    if (call.method === 'PATCH') {
      const hit = db.dishes.filter((r) => r.id === id);
      for (const r of hit) Object.assign(r, call.body);
      return json(200, hit);
    }
    return json(404, {});
  });
  return { db, fetchMock };
}

const R = (id, name, answer, party_size, extra = {}) => ({
  id,
  year: 2026,
  name,
  answer,
  party_size,
  note: '',
  created_at: '2026-12-09T22:05:00Z',
  updated_at: '2026-12-09T22:05:00Z',
  ...extra,
});
const D = (id, name, dish, extra = {}) => ({
  id,
  year: 2026,
  name,
  dish,
  created_at: '2026-12-09T22:05:00Z',
  updated_at: '2026-12-09T22:05:00Z',
  ...extra,
});

/** @param {string} access */
function signIn(access = 'test-host', refresh_token = 'good-refresh', expires_at = Date.now() + 3600e3) {
  sessionStorage.setItem('halolidays:host', JSON.stringify({ access_token: access, refresh_token, expires_at }));
}

const flush = () => new Promise((r) => setTimeout(r, 0));

/** @param {HTMLElement} el @param {string} label */
function btn(el, label) {
  const b = [...el.querySelectorAll('button')].find((x) => x.textContent === label);
  if (!b) throw new Error(`no button ${label}: ${el.textContent}`);
  return /** @type {HTMLButtonElement} */ (b);
}

/** @param {HTMLElement} el */
const statNums = (el) => [...el.querySelectorAll('.host-stat-num')].map((n) => n.textContent);

describe('mountHost', () => {
  /** @type {HTMLElement} */
  let el;
  beforeEach(() => {
    sessionStorage.clear();
    history.replaceState(null, '', '/host/');
    document.body.replaceChildren();
    el = document.createElement('main');
    document.body.append(el);
    setBase('http://mock.test', 'k');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('S3.1 signed out: shows a sign-in prompt and fetches no guest data', async () => {
    const { fetchMock } = backend({ rsvps: [R('1', 'Ana', 'going', 2)] });
    vi.stubGlobal('fetch', fetchMock);
    await mountHost(el, { year: 2026 });
    expect(el.querySelector('input[type=email]')).not.toBeNull();
    expect(el.textContent).toContain('Send sign-in link');
    expect(el.textContent).not.toContain('Ana');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sign-in form: empty email shows an error; a sent link shows Check your email', async () => {
    const { fetchMock, db } = backend();
    vi.stubGlobal('fetch', fetchMock);
    await mountHost(el, { year: 2026 });
    const form = /** @type {HTMLFormElement} */ (el.querySelector('form'));
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(el.querySelector('.host-error')?.textContent).toBe('Enter your email.');
    expect(fetchMock).not.toHaveBeenCalled();
    /** @type {HTMLInputElement} */ (el.querySelector('input')).value = 'host@example.test';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(el.textContent).toContain('Check your email for a sign-in link.');
    expect(db.calls[0].url).toContain('/auth/v1/otp');
  });

  it('sign-in form: a network failure shows an error and re-enables the button', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    await mountHost(el, { year: 2026 });
    /** @type {HTMLInputElement} */ (el.querySelector('input')).value = 'host@example.test';
    el.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(el.querySelector('.host-error')?.textContent).toMatch(/Couldn't send the link/);
    expect(btn(el, 'Send sign-in link').disabled).toBe(false);
  });

  it('sign-in form: 429 says to wait; 5xx shows an error; neither says Check your email', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response('{}', { status: 429 }));
    vi.stubGlobal('fetch', fetchMock);
    await mountHost(el, { year: 2026 });
    /** @type {HTMLInputElement} */ (el.querySelector('input')).value = 'host@example.test';
    el.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(el.querySelector('.host-error')?.textContent).toBe('Too many tries. Wait a few minutes and try again.');
    expect(el.textContent).not.toContain('Check your email');
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
    el.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(el.querySelector('.host-error')?.textContent).toMatch(/Couldn't send the link/);
    expect(el.textContent).not.toContain('Check your email');
    expect(btn(el, 'Send sign-in link').disabled).toBe(false);
  });

  it('sign-in form: 400 and 422 still show Check your email', async () => {
    for (const status of [400, 422]) {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status })));
      await mountHost(el, { year: 2026 });
      /** @type {HTMLInputElement} */ (el.querySelector('input')).value = 'host@example.test';
      el.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
      await flush();
      expect(el.textContent).toContain('Check your email for a sign-in link.');
    }
  });

  it('a magic link that comes back with #error says the link expired', async () => {
    const { fetchMock } = backend();
    vi.stubGlobal('fetch', fetchMock);
    history.replaceState(null, '', '/host/#error=access_denied&error_code=otp_expired&error_description=x');
    await mountHost(el, { year: 2026 });
    expect(location.hash).toBe('');
    expect(el.querySelector('.host-notice')?.textContent).toBe('That link expired. Send a new one.');
    expect(el.querySelector('input[type=email]')).not.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reads the magic-link session from the URL hash', async () => {
    const { fetchMock } = backend();
    vi.stubGlobal('fetch', fetchMock);
    history.replaceState(null, '', '/host/#access_token=test-host&refresh_token=good-refresh&expires_in=3600');
    await mountHost(el, { year: 2026 });
    expect(location.hash).toBe('');
    expect(el.textContent).toContain('Halolidays 2026');
  });

  it('S3.2 signed in host: totals and the replies table with name, answer, size, note, time', async () => {
    const { fetchMock, db } = backend({
      rsvps: [
        R('1', 'Ana', 'going', 3, { note: 'Vegetarian' }),
        R('2', 'Bo', 'maybe', 2),
        R('3', 'Cy', 'cant', 0),
        R('4', 'Old', 'going', 5, { year: 2027 }),
      ],
      dishes: [D('d1', 'Ana', 'Tamales')],
    });
    vi.stubGlobal('fetch', fetchMock);
    signIn();
    await mountHost(el, { year: 2026 });
    expect(statNums(el)).toEqual(['3', '2', '1']);
    expect(el.textContent).toContain("household can't go");
    const rows = [...el.querySelectorAll('.host-replies tbody tr')].map((tr) =>
      [...tr.querySelectorAll('td')].slice(0, 5).map((td) => td.textContent),
    );
    expect(rows).toEqual([
      ['Ana', 'Going', '3', 'Vegetarian', 'Dec 9, 2:05 PM'],
      ['Bo', 'Maybe', '2', '', 'Dec 9, 2:05 PM'],
      ['Cy', "Can't go", '0', '', 'Dec 9, 2:05 PM'],
    ]);
    expect([...el.querySelectorAll('.host-replies th')].map((t) => t.textContent).slice(0, 5)).toEqual([
      'Name',
      'Answer',
      'Party size',
      'Note',
      'Time',
    ]);
    // S3.7: only this year's rows are asked for.
    expect(db.calls.filter((c) => c.url.includes('year=')).every((c) => c.url.includes('year=eq.2026'))).toBe(true);
    expect(el.textContent).not.toContain('Old');
    expect(el.querySelector('.host-dishes')?.textContent).toContain('Tamales');
    for (const c of db.calls) expect(c.auth).toBe('Bearer test-host');
  });

  it('S3.7 a future year starts empty; S3 edge: no replies shows 0 and No replies yet.', async () => {
    const { fetchMock } = backend({ rsvps: [R('1', 'Ana', 'going', 3)], dishes: [D('d1', 'Ana', 'Pie')] });
    vi.stubGlobal('fetch', fetchMock);
    signIn();
    await mountHost(el, { year: 2027 });
    expect(statNums(el)).toEqual(['0', '0', '0']);
    expect(el.textContent).toContain('No replies yet.');
    expect(el.textContent).toContain('No dishes yet.');
    expect(el.textContent).not.toContain('Ana');
  });

  it('guest text is rendered as text, never HTML', async () => {
    const { fetchMock } = backend({ rsvps: [R('1', '<img src=x onerror=alert(1)>', 'going', 1)] });
    vi.stubGlobal('fetch', fetchMock);
    signIn();
    await mountHost(el, { year: 2026 });
    expect(el.querySelector('img')).toBeNull();
    expect(el.textContent).toContain('<img src=x onerror=alert(1)>');
  });

  it('S3.3 a signed-in non-host sees "This account isn\'t a host." and no data', async () => {
    const { fetchMock, db } = backend({ host: false, rsvps: [R('1', 'Ana', 'going', 2)] });
    vi.stubGlobal('fetch', fetchMock);
    signIn();
    await mountHost(el, { year: 2026 });
    expect(el.textContent).toContain("This account isn't a host.");
    expect(el.textContent).not.toContain('Ana');
    expect(db.calls.some((c) => c.url.includes('/rsvps'))).toBe(false);
    btn(el, 'Sign out').click();
    await flush();
    expect(el.querySelector('input[type=email]')).not.toBeNull();
  });

  it('S3.4 delete a reply after confirm; totals update', async () => {
    const { fetchMock, db } = backend({ rsvps: [R('1', 'Ana', 'going', 3), R('2', 'Ana', 'going', 3)] });
    vi.stubGlobal('fetch', fetchMock);
    signIn();
    await mountHost(el, { year: 2026 });
    expect(statNums(el)[0]).toBe('6');
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    const del = /** @type {HTMLButtonElement} */ (el.querySelector('.host-replies tr[data-id="2"] button'));
    del.click();
    await flush();
    expect(db.calls.some((c) => c.method === 'DELETE')).toBe(false);
    del.click();
    await flush();
    expect(confirm).toHaveBeenCalledTimes(2);
    const call = db.calls.find((c) => c.method === 'DELETE');
    expect(call?.url).toBe('/rest/v1/rsvps?id=eq.2');
    expect(el.querySelectorAll('.host-replies tbody tr')).toHaveLength(1);
    expect(statNums(el)[0]).toBe('3');
    expect(el.querySelector('.host-status')?.textContent).toBe('Reply deleted.');
  });

  it('S3.4 delete failure keeps the row and shows an error', async () => {
    const { fetchMock, db } = backend({ rsvps: [R('1', 'Ana', 'going', 3)] });
    vi.stubGlobal('fetch', fetchMock);
    signIn();
    await mountHost(el, { year: 2026 });
    db.overrides.push((c) => (c.method === 'DELETE' ? new Response(null, { status: 500 }) : undefined));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const del = /** @type {HTMLButtonElement} */ (el.querySelector('.host-replies tbody button'));
    del.click();
    await flush();
    expect(el.querySelector('.host-status')?.textContent).toMatch(/Couldn't delete that reply/);
    expect(el.querySelectorAll('.host-replies tbody tr')).toHaveLength(1);
    expect(del.disabled).toBe(false);
  });

  it('S3.5 edit a dish: validation, PATCH dish and name, row updates', async () => {
    const { fetchMock, db } = backend({ dishes: [D('d1', 'Ana', 'Tamales'), D('d2', 'Bo', 'Pie')] });
    vi.stubGlobal('fetch', fetchMock);
    signIn();
    await mountHost(el, { year: 2026 });
    /** @type {HTMLButtonElement} */ (el.querySelector('tr[data-id="d1"] button')).click();
    const [dishIn, nameIn] = /** @type {HTMLInputElement[]} */ ([...el.querySelectorAll('tr[data-id="d1"] input')]);
    expect(dishIn.value).toBe('Tamales');
    expect(document.activeElement).toBe(dishIn);
    dishIn.value = '';
    btn(el, 'Save').click();
    await flush();
    expect(el.querySelector('tr[data-id="d1"] .host-error')?.textContent).toBe('Add a dish.');
    expect(db.calls.some((c) => c.method === 'PATCH')).toBe(false);
    dishIn.value = ' Pork tamales ';
    nameIn.value = 'Ana M';
    btn(el, 'Save').click();
    await flush();
    const patch = db.calls.find((c) => c.method === 'PATCH');
    expect(patch?.url).toBe('/rest/v1/dishes?id=eq.d1&select=id,name,dish,created_at,updated_at');
    expect(patch?.body).toEqual({ dish: 'Pork tamales', name: 'Ana M' });
    expect(el.querySelector('tr[data-id="d1"]')?.textContent).toContain('Pork tamales');
    expect(el.querySelector('.host-status')?.textContent).toBe('Dish saved.');
  });

  it('S3.5 edit cancel restores the view; edit of an already removed dish drops it', async () => {
    const { fetchMock, db } = backend({ dishes: [D('d1', 'Ana', 'Tamales')] });
    vi.stubGlobal('fetch', fetchMock);
    signIn();
    await mountHost(el, { year: 2026 });
    btn(el, 'Edit').click();
    btn(el, 'Cancel').click();
    expect(el.querySelector('tr[data-id="d1"] input')).toBeNull();
    btn(el, 'Edit').click();
    db.dishes = [];
    btn(el, 'Save').click();
    await flush();
    expect(el.querySelector('.host-status')?.textContent).toBe('That dish was already removed.');
    expect(el.textContent).toContain('No dishes yet.');
  });

  it('S3.5 edit save failure keeps the edit open with an error', async () => {
    const { fetchMock, db } = backend({ dishes: [D('d1', 'Ana', 'Tamales')] });
    vi.stubGlobal('fetch', fetchMock);
    signIn();
    await mountHost(el, { year: 2026 });
    btn(el, 'Edit').click();
    db.overrides.push((c) => (c.method === 'PATCH' ? new Response(null, { status: 500 }) : undefined));
    btn(el, 'Save').click();
    await flush();
    expect(el.querySelector('.host-status')?.textContent).toMatch(/Couldn't save that dish/);
    expect(btn(el, 'Save').disabled).toBe(false);
  });

  it('S3.5 delete a dish after confirm', async () => {
    const { fetchMock, db } = backend({ dishes: [D('d1', 'Ana', 'Tamales')] });
    vi.stubGlobal('fetch', fetchMock);
    signIn();
    await mountHost(el, { year: 2026 });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
    btn(el, 'Delete').click();
    await flush();
    expect(db.dishes).toHaveLength(1);
    btn(el, 'Delete').click();
    await flush();
    expect(confirm.mock.calls[1][0]).toBe('Delete Tamales from Ana?');
    expect(db.dishes).toHaveLength(0);
    expect(el.textContent).toContain('No dishes yet.');
    expect(el.querySelector('.host-status')?.textContent).toBe('Dish deleted.');
  });

  it('S3.5 dish delete failure shows an error', async () => {
    const { fetchMock, db } = backend({ dishes: [D('d1', 'Ana', 'Tamales')] });
    vi.stubGlobal('fetch', fetchMock);
    signIn();
    await mountHost(el, { year: 2026 });
    db.overrides.push((c) => (c.method === 'DELETE' ? new Response(null, { status: 500 }) : undefined));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    btn(el, 'Delete').click();
    await flush();
    expect(el.querySelector('.host-status')?.textContent).toMatch(/Couldn't delete that dish/);
  });

  it('S3.6 Download gives a replies CSV and a food CSV', async () => {
    const { fetchMock } = backend({ rsvps: [R('1', 'Ana', 'going', 3)], dishes: [D('d1', 'Bo', 'Pie')] });
    vi.stubGlobal('fetch', fetchMock);
    signIn();
    await mountHost(el, { year: 2026 });
    /** @type {Blob[]} */
    const blobs = [];
    /** @type {string[]} */
    const names = [];
    URL.createObjectURL = vi.fn((b) => {
      blobs.push(/** @type {Blob} */ (b));
      return 'blob:x';
    });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
      names.push(/** @type {HTMLAnchorElement} */ (this).download);
    });
    btn(el, 'Download replies CSV').click();
    btn(el, 'Download food CSV').click();
    expect(names).toEqual(['halolidays-2026-replies.csv', 'halolidays-2026-food.csv']);
    const [replies, food] = await Promise.all(blobs.map((b) => b.text()));
    expect(replies).toContain('Name,Answer,Party size,Note');
    expect(replies).toContain('Ana,Going,3,');
    expect(food).toContain('Name,Dish');
    expect(food).toContain('Bo,Pie,');
    expect(blobs[0].type).toBe('text/csv;charset=utf-8');
    expect(document.body.querySelector('a[download]')).toBeNull();
  });

  it('S3 edge: 401 mid-session refreshes once and retries', async () => {
    const { fetchMock, db } = backend({ rsvps: [R('1', 'Ana', 'going', 3)] });
    db.validTokens = new Set(['test-host']);
    vi.stubGlobal('fetch', fetchMock);
    signIn('stale-token');
    await mountHost(el, { year: 2026 });
    expect(db.calls.some((c) => c.url.startsWith('/auth/v1/token'))).toBe(true);
    expect(el.textContent).toContain('Ana');
  });

  it('S3 edge: an expired stored session is refreshed before the first call', async () => {
    const { fetchMock, db } = backend({ rsvps: [R('1', 'Ana', 'going', 3)] });
    vi.stubGlobal('fetch', fetchMock);
    signIn('test-host', 'good-refresh', Date.now() - 1000);
    await mountHost(el, { year: 2026 });
    expect(db.calls[0].url).toContain('/auth/v1/token');
    expect(el.textContent).toContain('Ana');
  });

  it('S3 edge: expired session with a dead refresh token returns to sign-in', async () => {
    const { fetchMock } = backend({ rsvps: [R('1', 'Ana', 'going', 3)] });
    vi.stubGlobal('fetch', fetchMock);
    signIn('test-host', 'dead', Date.now() - 1000);
    await mountHost(el, { year: 2026 });
    expect(el.textContent).toContain('Your session ended. Sign in again.');
    expect(el.textContent).not.toContain('Ana');
  });

  it('S3 edge: session expires mid edit, the edit is not saved and sign-in returns', async () => {
    const { fetchMock, db } = backend({ dishes: [D('d1', 'Ana', 'Tamales')] });
    vi.stubGlobal('fetch', fetchMock);
    signIn('test-host', 'dead');
    await mountHost(el, { year: 2026 });
    btn(el, 'Edit').click();
    db.validTokens.clear();
    /** @type {HTMLInputElement} */ (el.querySelector('tr[data-id="d1"] input')).value = 'Changed';
    btn(el, 'Save').click();
    await flush();
    await flush();
    expect(db.dishes[0].dish).toBe('Tamales');
    expect(el.textContent).toContain('Your session ended. Sign in again.');
    expect(sessionStorage.getItem('halolidays:host')).toBeNull();
  });

  it('S3 edge: refresh succeeds but the new token is still rejected, sign-in returns', async () => {
    const { fetchMock, db } = backend({ rsvps: [R('1', 'Ana', 'going', 3)] });
    db.validTokens.clear();
    vi.stubGlobal('fetch', fetchMock);
    signIn('stale');
    await mountHost(el, { year: 2026 });
    expect(el.textContent).toContain('Your session ended. Sign in again.');
  });

  it('S3 edge: a network failure during refresh keeps the session and shows Try again', async () => {
    const { fetchMock, db } = backend({ rsvps: [R('1', 'Ana', 'going', 3)] });
    let offline = true;
    db.overrides.push((call) => {
      if (offline && call.url.startsWith('/auth/v1/token')) throw new TypeError('offline');
      return undefined;
    });
    vi.stubGlobal('fetch', fetchMock);
    signIn('test-host', 'good-refresh', Date.now() - 1000);
    await mountHost(el, { year: 2026 });
    expect(el.textContent).not.toContain('Your session ended.');
    expect(el.textContent).toContain("Couldn't load replies.");
    expect(sessionStorage.getItem('halolidays:host')).not.toBeNull();
    offline = false;
    btn(el, 'Try again').click();
    await flush();
    await flush();
    expect(el.textContent).toContain('Ana');
  });

  it('S3 edge: a network failure during refresh mid-session keeps the session', async () => {
    const { fetchMock, db } = backend({ rsvps: [R('1', 'Ana', 'going', 3)] });
    vi.stubGlobal('fetch', fetchMock);
    signIn();
    await mountHost(el, { year: 2026 });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    db.validTokens.clear();
    db.overrides.push((call) => {
      if (call.url.startsWith('/auth/v1/token')) throw new TypeError('offline');
      return undefined;
    });
    btn(el, 'Delete').click();
    await flush();
    await flush();
    expect(el.textContent).not.toContain('Your session ended.');
    expect(el.querySelector('.host-status')?.textContent).toBe("Couldn't delete that reply. Try again.");
    expect(sessionStorage.getItem('halolidays:host')).not.toBeNull();
    expect(btn(el, 'Delete').disabled).toBe(false);
  });

  it('403 on a host call is a permission error, not a sign-out', async () => {
    const { fetchMock, db } = backend({ rsvps: [R('1', 'Ana', 'going', 3)] });
    vi.stubGlobal('fetch', fetchMock);
    signIn();
    await mountHost(el, { year: 2026 });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    db.overrides.push((call) =>
      call.method === 'DELETE' ? new Response(JSON.stringify({ code: '42501' }), { status: 403 }) : undefined,
    );
    btn(el, 'Delete').click();
    await flush();
    expect(el.querySelector('.host-status')?.textContent).toBe("You don't have permission to do that.");
    expect(el.textContent).toContain('Ana');
    expect(sessionStorage.getItem('halolidays:host')).not.toBeNull();
    expect(db.calls.some((c) => c.url.startsWith('/auth/v1/'))).toBe(false);
  });

  it('403 while loading shows a permission message with Try again and Sign out', async () => {
    const { fetchMock, db } = backend({ rsvps: [R('1', 'Ana', 'going', 3)] });
    db.overrides.push((call) => (call.url.startsWith('/rest/') ? new Response('{}', { status: 403 }) : undefined));
    vi.stubGlobal('fetch', fetchMock);
    signIn();
    await mountHost(el, { year: 2026 });
    expect(el.textContent).toContain("You don't have permission to see this.");
    expect(btn(el, 'Try again')).toBeTruthy();
    expect(sessionStorage.getItem('halolidays:host')).not.toBeNull();
    btn(el, 'Sign out').click();
    await flush();
    expect(sessionStorage.getItem('halolidays:host')).toBeNull();
    expect(el.querySelector('input[type=email]')).not.toBeNull();
  });

  it('load failure shows Try again, which reloads', async () => {
    const { fetchMock, db } = backend({ rsvps: [R('1', 'Ana', 'going', 3)] });
    let fail = true;
    db.overrides.push(() => (fail ? new Response(null, { status: 503 }) : undefined));
    vi.stubGlobal('fetch', fetchMock);
    signIn();
    await mountHost(el, { year: 2026 });
    expect(el.textContent).toContain("Couldn't load replies.");
    fail = false;
    btn(el, 'Try again').click();
    await flush();
    await flush();
    expect(el.textContent).toContain('Ana');
  });

  it('Sign out on the dashboard clears the session and shows the prompt', async () => {
    const { fetchMock, db } = backend();
    vi.stubGlobal('fetch', fetchMock);
    signIn();
    await mountHost(el, { year: 2026 });
    btn(el, 'Sign out').click();
    await flush();
    expect(sessionStorage.getItem('halolidays:host')).toBeNull();
    expect(db.calls.some((c) => c.url === '/auth/v1/logout')).toBe(true);
    expect(el.querySelector('input[type=email]')).not.toBeNull();
  });
});

describe('host.js auto-mount', () => {
  it('mounts on main[data-mount="host"] using data-year', async () => {
    sessionStorage.clear();
    document.body.innerHTML = '<main id="host" data-mount="host" data-year="2026"></main>';
    vi.resetModules();
    await import('../../js/host.js');
    await flush();
    expect(document.querySelector('main')?.textContent).toContain('Send sign-in link');
  });
});
