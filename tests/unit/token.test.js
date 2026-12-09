// Per-device edit token and own-dish memory (S1.5, S1.6, S2.3 rely on these).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/** Fresh module so the in-memory fallback map starts empty. */
async function load() {
  vi.resetModules();
  return import('../../js/token.js');
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('deviceToken', () => {
  it('creates a 43-char base64url token and stores it', async () => {
    const { deviceToken } = await load();
    const t = deviceToken();
    expect(t).toMatch(TOKEN_RE);
    expect(localStorage.getItem('halolidays:token')).toBe(t);
  });

  it('returns the same token on later calls and page loads', async () => {
    const a = (await load()).deviceToken();
    const b = (await load()).deviceToken();
    expect(b).toBe(a);
  });

  it('replaces a malformed stored token', async () => {
    localStorage.setItem('halolidays:token', 'short');
    const { deviceToken } = await load();
    const t = deviceToken();
    expect(t).toMatch(TOKEN_RE);
    expect(t).not.toBe('short');
  });

  it('two devices get different tokens', async () => {
    const a = (await load()).deviceToken();
    localStorage.clear();
    const b = (await load()).deviceToken();
    expect(a).not.toBe(b);
  });

  it('keeps working in memory when localStorage throws (private mode)', async () => {
    const { deviceToken, rememberDish, myDishIds } = await load();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const t = deviceToken();
    expect(t).toMatch(TOKEN_RE);
    expect(deviceToken()).toBe(t);
    rememberDish(2026, 'a');
    expect(myDishIds(2026)).toEqual(['a']);
  });
});

describe('own dish ids', () => {
  it('remembers, de-duplicates and forgets ids per year', async () => {
    const { myDishIds, rememberDish, forgetDish } = await load();
    expect(myDishIds(2026)).toEqual([]);
    rememberDish(2026, 'a');
    rememberDish(2026, 'b');
    rememberDish(2026, 'a');
    rememberDish(2027, 'c');
    expect(myDishIds(2026)).toEqual(['a', 'b']);
    expect(myDishIds(2027)).toEqual(['c']);
    forgetDish(2026, 'a');
    expect(myDishIds(2026)).toEqual(['b']);
    expect(JSON.parse(localStorage.getItem('halolidays:dishes:2026') ?? '')).toEqual(['b']);
  });

  it('ignores corrupt or non-array stored data', async () => {
    const { myDishIds } = await load();
    localStorage.setItem('halolidays:dishes:2026', '{not json');
    expect(myDishIds(2026)).toEqual([]);
    localStorage.setItem('halolidays:dishes:2026', '{"a":1}');
    expect(myDishIds(2026)).toEqual([]);
    localStorage.setItem('halolidays:dishes:2026', '["x", 3, null]');
    expect(myDishIds(2026)).toEqual(['x']);
  });
});

describe('newId', () => {
  it('returns distinct UUIDs', async () => {
    const { newId } = await load();
    const a = newId();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(newId()).not.toBe(a);
  });
});
