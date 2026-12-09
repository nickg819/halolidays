// js/auth.js session handling (S3.1, S3 edge: expired session).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { setBase } from '../../js/api.js';
import { readSessionFromHash, getSession, requestLink, refresh, signOut } from '../../js/auth.js';

const KEY = 'halolidays:host';

/** @type {import('vitest').Mock} */
let fetchMock;

/**
 * @param {number} status
 * @param {unknown} [body]
 */
const res = (status, body) =>
  new Response(body === undefined ? null : typeof body === 'string' ? body : JSON.stringify(body), { status });

beforeEach(() => {
  sessionStorage.clear();
  history.replaceState(null, '', '/host/');
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  setBase('https://auth.test', 'k');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** @param {Record<string, unknown>} s */
const putSession = (s) => sessionStorage.setItem(KEY, JSON.stringify(s));

describe('readSessionFromHash', () => {
  it('returns no session and leaves the URL alone with no hash or an unrelated hash', () => {
    expect(readSessionFromHash()).toEqual({ session: null, error: false });
    history.replaceState(null, '', '/host/#replies');
    expect(readSessionFromHash()).toEqual({ session: null, error: false });
    expect(location.hash).toBe('#replies');
  });

  it('stores the magic-link session and clears the hash', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    history.replaceState(null, '', '/host/?x=1#access_token=abc&refresh_token=r1&expires_in=3600&token_type=bearer');
    const { session: s, error } = readSessionFromHash();
    expect(error).toBe(false);
    expect(s).toEqual({ access_token: 'abc', refresh_token: 'r1', expires_at: 1_000_000 + 3600_000 });
    expect(location.hash).toBe('');
    expect(location.search).toBe('?x=1');
    expect(getSession()).toEqual(s);
  });

  it('uses expires_at (seconds) when expires_in is missing, else one hour', () => {
    vi.useFakeTimers({ now: 5_000 });
    history.replaceState(null, '', '/host/#access_token=a&refresh_token=r&expires_at=2000000000');
    expect(readSessionFromHash().session?.expires_at).toBe(2_000_000_000_000);
    history.replaceState(null, '', '/host/#access_token=a&refresh_token=r');
    expect(readSessionFromHash().session?.expires_at).toBe(5_000 + 3600_000);
  });

  it('flags an error hash, clears it, and stores nothing', () => {
    history.replaceState(null, '', '/host/#error=access_denied&error_code=otp_expired');
    expect(readSessionFromHash()).toEqual({ session: null, error: true });
    expect(location.hash).toBe('');
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it('still returns the session when sessionStorage is blocked', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    history.replaceState(null, '', '/host/#access_token=a&refresh_token=r&expires_in=60');
    expect(readSessionFromHash().session?.access_token).toBe('a');
  });
});

describe('getSession', () => {
  it('returns null when nothing, bad JSON or a wrong shape is stored', () => {
    expect(getSession()).toBeNull();
    sessionStorage.setItem(KEY, '{bad');
    expect(getSession()).toBeNull();
    putSession({ access_token: '', refresh_token: 'r', expires_at: 1 });
    expect(getSession()).toBeNull();
    putSession({ access_token: 'a', refresh_token: 'r', expires_at: '1' });
    expect(getSession()).toBeNull();
    sessionStorage.setItem(KEY, 'null');
    expect(getSession()).toBeNull();
  });

  it('returns a stored valid session', () => {
    const s = { access_token: 'a', refresh_token: 'r', expires_at: 123 };
    putSession(s);
    expect(getSession()).toEqual(s);
  });
});

describe('requestLink', () => {
  it('POSTs the trimmed email with create_user false and a redirect to /host/', async () => {
    fetchMock.mockResolvedValue(res(200, {}));
    await requestLink('  host@example.test ');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`https://auth.test/auth/v1/otp?redirect_to=${encodeURIComponent(`${location.origin}/host/`)}`);
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ apikey: 'k' });
    expect(init.headers.Authorization).toBeUndefined();
    expect(JSON.parse(init.body)).toEqual({ email: 'host@example.test', create_user: false });
  });

  it('resolves the same way for unknown emails (400/422) so emails cannot be probed', async () => {
    fetchMock.mockResolvedValueOnce(res(400, { msg: 'nope' }));
    await expect(requestLink('a@b.c')).resolves.toBeUndefined();
    fetchMock.mockResolvedValueOnce(res(422, { msg: 'nope' }));
    await expect(requestLink('a@b.c')).resolves.toBeUndefined();
  });

  it('rejects with network when the request never reaches the server', async () => {
    fetchMock.mockRejectedValue(new TypeError('offline'));
    await expect(requestLink('a@b.c')).rejects.toMatchObject({ kind: 'network', code: 'network' });
  });

  it('rejects with rate_limited on 429', async () => {
    fetchMock.mockResolvedValue(res(429, { msg: 'slow down' }));
    await expect(requestLink('a@b.c')).rejects.toMatchObject({ kind: 'network', code: 'rate_limited' });
  });

  it('rejects with network on 5xx and other statuses', async () => {
    fetchMock.mockResolvedValueOnce(res(500));
    await expect(requestLink('a@b.c')).rejects.toMatchObject({ code: 'network' });
    fetchMock.mockResolvedValueOnce(res(503));
    await expect(requestLink('a@b.c')).rejects.toMatchObject({ code: 'network' });
    fetchMock.mockResolvedValueOnce(res(404));
    await expect(requestLink('a@b.c')).rejects.toMatchObject({ code: 'network' });
  });
});

describe('refresh', () => {
  it('returns null and clears when there is no session', async () => {
    expect(await refresh()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('exchanges the refresh token and stores the new session', async () => {
    vi.useFakeTimers({ now: 10_000 });
    putSession({ access_token: 'old', refresh_token: 'r1', expires_at: 1 });
    fetchMock.mockResolvedValue(res(200, { access_token: 'new', refresh_token: 'r2', expires_in: 3600 }));
    const s = await refresh();
    expect(s).toEqual({ access_token: 'new', refresh_token: 'r2', expires_at: 10_000 + 3600_000 });
    expect(getSession()).toEqual(s);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://auth.test/auth/v1/token?grant_type=refresh_token');
    expect(JSON.parse(init.body)).toEqual({ refresh_token: 'r1' });
  });

  it('shares one request between concurrent callers', async () => {
    putSession({ access_token: 'old', refresh_token: 'r1', expires_at: 1 });
    fetchMock.mockResolvedValue(res(200, { access_token: 'new', refresh_token: 'r2', expires_in: 3600 }));
    const [a, b] = await Promise.all([refresh(), refresh()]);
    expect(a).toBe(b);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('clears the session when the refresh is rejected', async () => {
    putSession({ access_token: 'old', refresh_token: 'r1', expires_at: 1 });
    fetchMock.mockResolvedValue(res(400, { error_code: 'refresh_token_not_found' }));
    expect(await refresh()).toBeNull();
    expect(getSession()).toBeNull();
  });

  it('clears on a bad JSON body or a body without access_token', async () => {
    putSession({ access_token: 'old', refresh_token: 'r1', expires_at: 1 });
    fetchMock.mockResolvedValueOnce(res(200, 'not json'));
    expect(await refresh()).toBeNull();
    expect(getSession()).toBeNull();
    putSession({ access_token: 'old', refresh_token: 'r1', expires_at: 1 });
    fetchMock.mockResolvedValueOnce(res(200, { refresh_token: 'x' }));
    expect(await refresh()).toBeNull();
    expect(getSession()).toBeNull();
    putSession({ access_token: 'old', refresh_token: 'r1', expires_at: 1 });
    fetchMock.mockResolvedValueOnce(res(200, 'null'));
    expect(await refresh()).toBeNull();
  });

  it('rejects with network but keeps the session when offline', async () => {
    putSession({ access_token: 'old', refresh_token: 'r1', expires_at: 1 });
    fetchMock.mockRejectedValue(new TypeError('offline'));
    await expect(refresh()).rejects.toMatchObject({ kind: 'network', code: 'network' });
    expect(getSession()?.access_token).toBe('old');
  });

  it('rejects with network but keeps the session on a 5xx', async () => {
    putSession({ access_token: 'old', refresh_token: 'r1', expires_at: 1 });
    fetchMock.mockResolvedValue(res(503));
    await expect(refresh()).rejects.toMatchObject({ kind: 'network' });
    expect(getSession()?.access_token).toBe('old');
  });
});

describe('signOut', () => {
  it('clears the session and calls logout with the bearer token', async () => {
    putSession({ access_token: 'acc', refresh_token: 'r', expires_at: 1 });
    fetchMock.mockResolvedValue(res(204));
    await signOut();
    expect(getSession()).toBeNull();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://auth.test/auth/v1/logout');
    expect(init.headers.Authorization).toBe('Bearer acc');
  });

  it('does nothing remote when not signed in', async () => {
    await signOut();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('still signs out locally when logout fails', async () => {
    putSession({ access_token: 'acc', refresh_token: 'r', expires_at: 1 });
    fetchMock.mockRejectedValue(new TypeError('offline'));
    await expect(signOut()).resolves.toBeUndefined();
    expect(getSession()).toBeNull();
  });

  it('survives a blocked sessionStorage', async () => {
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    await expect(signOut()).resolves.toBeUndefined();
  });
});
