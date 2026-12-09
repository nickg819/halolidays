// js/api.js: request shape and error mapping (blueprint section 3) against a stubbed fetch.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { rpc, hostGet, hostPatch, hostDelete, setBase, getBase, ApiError } from '../../js/api.js';

/**
 * @param {number} status
 * @param {unknown} [body]
 */
function res(status, body) {
  const text = body === undefined ? null : typeof body === 'string' ? body : JSON.stringify(body);
  return new Response(text, { status });
}

/** @type {import('vitest').Mock} */
let fetchMock;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  setBase('https://example.test/', 'pub-key');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** @param {() => Promise<unknown>} fn */
async function caught(fn) {
  try {
    await fn();
  } catch (e) {
    return e;
  }
  throw new Error('expected a rejection');
}

describe('getBase / setBase', () => {
  it('strips trailing slashes and returns the override', () => {
    expect(getBase()).toEqual({ url: 'https://example.test', key: 'pub-key' });
  });
});

describe('rpc', () => {
  it('POSTs JSON params to /rest/v1/rpc/<fn> with apikey and no Authorization', async () => {
    fetchMock.mockResolvedValue(res(200, { id: 'x' }));
    const out = await rpc('submit_rsvp', { p_year: 2026 });
    expect(out).toEqual({ id: 'x' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://example.test/rest/v1/rpc/submit_rsvp');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ apikey: 'pub-key', 'Content-Type': 'application/json' });
    expect(init.headers.Authorization).toBeUndefined();
    expect(JSON.parse(init.body)).toEqual({ p_year: 2026 });
  });

  it('returns null for an empty or non-JSON body and for JSON null', async () => {
    fetchMock.mockResolvedValueOnce(res(200, 'null'));
    expect(await rpc('get_my_rsvp', {})).toBeNull();
    fetchMock.mockResolvedValueOnce(res(200));
    expect(await rpc('get_my_rsvp', {})).toBeNull();
    fetchMock.mockResolvedValueOnce(res(200, '<html>'));
    expect(await rpc('get_my_rsvp', {})).toBeNull();
  });

  it('maps P0001 field codes to kind field with the code', async () => {
    fetchMock.mockResolvedValue(res(400, { code: 'P0001', message: 'invalid_name' }));
    const e = await caught(() => rpc('submit_rsvp', {}));
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ kind: 'field', code: 'invalid_name' });
  });

  it('maps P0001 not_found to kind not_found', async () => {
    fetchMock.mockResolvedValue(res(400, { code: 'P0001', message: 'not_found' }));
    expect(await caught(() => rpc('remove_dish', {}))).toMatchObject({ kind: 'not_found', code: 'not_found' });
  });

  it('maps P0001 with no message to invalid_input', async () => {
    fetchMock.mockResolvedValue(res(400, { code: 'P0001' }));
    expect(await caught(() => rpc('x', {}))).toMatchObject({ kind: 'field', code: 'invalid_input' });
  });

  it('maps check constraint 23514 to field invalid_input', async () => {
    fetchMock.mockResolvedValue(res(400, { code: '23514', message: 'violates check' }));
    expect(await caught(() => rpc('x', {}))).toMatchObject({ kind: 'field', code: 'invalid_input' });
  });

  it('maps 401 and 404 on guest calls to config_error', async () => {
    fetchMock.mockResolvedValueOnce(res(401, { message: 'No API key' }));
    expect(await caught(() => rpc('x', {}))).toMatchObject({ kind: 'config', code: 'config_error' });
    fetchMock.mockResolvedValueOnce(res(404, { code: 'PGRST202' }));
    expect(await caught(() => rpc('x', {}))).toMatchObject({ kind: 'config', code: 'config_error' });
    fetchMock.mockResolvedValueOnce(res(400, 'not json'));
    expect(await caught(() => rpc('x', {}))).toMatchObject({ kind: 'config', code: 'config_error' });
  });

  it('maps 5xx and network failures to retryable network errors', async () => {
    fetchMock.mockResolvedValueOnce(res(500, { message: 'boom' }));
    expect(await caught(() => rpc('x', {}))).toMatchObject({ kind: 'network', code: 'network' });
    fetchMock.mockResolvedValueOnce(res(503));
    expect(await caught(() => rpc('x', {}))).toMatchObject({ kind: 'network' });
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await caught(() => rpc('x', {}))).toMatchObject({ kind: 'network', code: 'network' });
  });

  it('ApiError is an Error with name and message', () => {
    const e = new ApiError('field', 'invalid_name');
    expect(e).toBeInstanceOf(Error);
    expect(e.name).toBe('ApiError');
    expect(e.message).toBe('invalid_name');
  });
});

describe('host calls', () => {
  it('hostGet sends Bearer token and returns the array', async () => {
    fetchMock.mockResolvedValue(res(200, [{ user_id: 'u' }]));
    expect(await hostGet('/rest/v1/hosts?select=user_id', 'tok')).toEqual([{ user_id: 'u' }]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://example.test/rest/v1/hosts?select=user_id');
    expect(init.method).toBe('GET');
    expect(init.body).toBeUndefined();
    expect(init.headers).toMatchObject({ apikey: 'pub-key', Authorization: 'Bearer tok' });
  });

  it('hostGet returns [] for a non-array body', async () => {
    fetchMock.mockResolvedValue(res(200, { a: 1 }));
    expect(await hostGet('/x', 't')).toEqual([]);
  });

  it('hostPatch sends return=representation and the JSON body', async () => {
    fetchMock.mockResolvedValueOnce(res(200, [{ id: '1', dish: 'Pie' }]));
    expect(await hostPatch('/rest/v1/dishes?id=eq.1', { dish: 'Pie' }, 't')).toEqual([{ id: '1', dish: 'Pie' }]);
    const [, init] = fetchMock.mock.calls[0];
    expect(init.method).toBe('PATCH');
    expect(init.headers.Prefer).toBe('return=representation');
    expect(JSON.parse(init.body)).toEqual({ dish: 'Pie' });
    fetchMock.mockResolvedValueOnce(res(200, 'null'));
    expect(await hostPatch('/x', {}, 't')).toEqual([]);
  });

  it('hostDelete sends return=minimal and resolves on 204', async () => {
    fetchMock.mockResolvedValue(res(204));
    await expect(hostDelete('/rest/v1/rsvps?id=eq.1', 't')).resolves.toBeUndefined();
    const [, init] = fetchMock.mock.calls[0];
    expect(init.method).toBe('DELETE');
    expect(init.headers.Prefer).toBe('return=minimal');
  });

  it('maps 401 on host calls to auth and 403 to permission', async () => {
    fetchMock.mockResolvedValueOnce(res(401, { code: 'PGRST301' }));
    expect(await caught(() => hostGet('/x', 't'))).toMatchObject({ kind: 'auth', code: 'auth' });
    fetchMock.mockResolvedValueOnce(res(403, { code: '42501' }));
    expect(await caught(() => hostDelete('/x', 't'))).toMatchObject({ kind: 'permission', code: 'permission' });
  });

  it('maps host 404 to config and 5xx to network', async () => {
    fetchMock.mockResolvedValueOnce(res(404, {}));
    expect(await caught(() => hostGet('/x', 't'))).toMatchObject({ kind: 'config' });
    fetchMock.mockResolvedValueOnce(res(502));
    expect(await caught(() => hostPatch('/x', {}, 't'))).toMatchObject({ kind: 'network' });
  });
});
