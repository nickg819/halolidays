// @vitest-environment-options {"url": "https://halolidays.com/2026/"}
// Default base URL rules in js/api.js: production uses js/config.js; localhost uses the mock.
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../../js/config.js', () => ({
  SUPABASE_URL: 'https://proj.supabase.co/',
  SUPABASE_KEY: 'sb_publishable_x',
  RSVP_BY: null,
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('getBase without an override', () => {
  it('uses SUPABASE_URL and SUPABASE_KEY on the real site', async () => {
    const { getBase } = await import('../../js/api.js');
    expect(location.hostname).toBe('halolidays.com');
    expect(getBase()).toEqual({ url: 'https://proj.supabase.co', key: 'sb_publishable_x' });
  });

  it('uses the local mock on localhost', async () => {
    const { getBase } = await import('../../js/api.js');
    vi.stubGlobal('location', { hostname: 'localhost' });
    expect(getBase()).toEqual({ url: 'http://localhost:54329', key: 'local-test-key' });
    vi.stubGlobal('location', { hostname: '127.0.0.1' });
    expect(getBase().url).toBe('http://localhost:54329');
  });

  it('auth calls follow the same base (blueprint v2 item 2)', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { requestLink } = await import('../../js/auth.js');
    await requestLink('host@example.test');
    expect(fetchMock.mock.calls[0][0]).toMatch(/^https:\/\/proj\.supabase\.co\/auth\/v1\/otp\?redirect_to=/);
    expect(fetchMock.mock.calls[0][1].headers.apikey).toBe('sb_publishable_x');
  });
});
