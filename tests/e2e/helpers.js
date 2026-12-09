// Shared e2e helpers. The mock API keeps one in-memory state for every worker and
// project, so each test takes a cross-process lock, resets the mock, and releases
// the lock when it ends. This keeps `npm run e2e` correct with parallel workers.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test as base, expect } from '@playwright/test';

export const MOCK = 'http://localhost:54329';
export const YEAR = 2026;
const LOCK = path.join(os.tmpdir(), 'halolidays-e2e-mock.lock');

/** @param {number} pid */
function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function acquire() {
  for (;;) {
    try {
      fs.mkdirSync(LOCK);
      fs.writeFileSync(path.join(LOCK, 'pid'), String(process.pid));
      return;
    } catch {
      // Held. Steal it if the holder died.
      try {
        const pid = Number(fs.readFileSync(path.join(LOCK, 'pid'), 'utf8'));
        if (pid && !alive(pid)) fs.rmSync(LOCK, { recursive: true, force: true });
      } catch {
        // pid file not written yet
      }
      await new Promise((r) => setTimeout(r, 50));
    }
  }
}

function release() {
  fs.rmSync(LOCK, { recursive: true, force: true });
}

/**
 * Host session for sessionStorage['halolidays:host'].
 * @param {{ access_token?: string, refresh_token?: string, expires_in_ms?: number }} [s]
 */
export function hostSession(s = {}) {
  return {
    access_token: s.access_token ?? 'test-host',
    refresh_token: s.refresh_token ?? 'test-refresh',
    expires_at: Date.now() + (s.expires_in_ms ?? 3600e3),
  };
}

export const test = base.extend({
  mock: [
    async ({ request }, use) => {
      await acquire();
      try {
        const r = await request.post(`${MOCK}/__reset`);
        expect(r.status()).toBe(204);
        await use({
          /** @param {{ rsvps?: any[], dishes?: any[] }} data */
          seed: async (data) => {
            const res = await request.post(`${MOCK}/__seed`, { data });
            expect(res.ok()).toBe(true);
          },
          /** @param {number} status @param {number} [count] */
          fail: async (status, count = 1) => {
            await request.post(`${MOCK}/__fail`, { data: { status, count } });
          },
          /** Host view of a table, straight from the mock API. @param {'rsvps' | 'dishes'} table */
          rows: async (table, year = YEAR) => {
            const res = await request.get(`${MOCK}/rest/v1/${table}?year=eq.${year}&order=created_at.asc`, {
              headers: { apikey: 'local-test-key', Authorization: 'Bearer test-host' },
            });
            expect(res.status()).toBe(200);
            return res.json();
          },
        });
      } finally {
        release();
      }
    },
    { auto: true, timeout: 600_000 },
  ],

  /** Sign the page in as host (or another bearer) before any script runs. */
  signInAs: async ({ page }, use) => {
    await use(async (/** @type {Record<string, unknown>} */ session) => {
      await page.addInitScript((s) => {
        try {
          sessionStorage.setItem('halolidays:host', JSON.stringify(s));
        } catch {
          // about:blank has no storage
        }
      }, session);
    });
  },
});

export { expect };

/**
 * Serve js/config.js with a different RSVP_BY.
 * @param {import('@playwright/test').Page} page
 * @param {string} iso
 */
export async function withRsvpBy(page, iso) {
  await page.route('**/js/config.js', async (route) => {
    const res = await route.fetch();
    const body = (await res.text()).replace(/RSVP_BY = null/, `RSVP_BY = '${iso}'`);
    await route.fulfill({ response: res, body });
  });
}
