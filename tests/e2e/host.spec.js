// Story 3: Host sees replies and manages food, against the mock API.
import fs from 'node:fs';
import { test, expect, hostSession, MOCK } from './helpers.js';

const SEED = {
  rsvps: [
    { name: 'Ana', answer: 'going', party_size: 3, note: 'No nuts' },
    { name: 'Bo', answer: 'maybe', party_size: 2 },
    { name: 'Cy', answer: 'cant', party_size: 0 },
    { name: 'Junk', answer: 'going', party_size: 20, note: '=cmd()' },
    { name: 'Next Year', answer: 'going', party_size: 7, year: 2027 },
  ],
  dishes: [
    { name: 'Ana', dish: 'Tamales' },
    { name: 'Bo', dish: 'Pie, apple' },
    { name: 'Later', dish: 'Future cake', year: 2027 },
  ],
};

/** @param {import('@playwright/test').Page} page */
const stats = (page) => page.locator('.host-stat-num');

test.describe('Story 3: host page', () => {
  test('S3.1 signed out: sign-in prompt and no guest data', async ({ page, mock }) => {
    await mock.seed(SEED);
    /** @type {string[]} */
    const dataCalls = [];
    page.on('request', (r) => {
      if (/\/rest\/v1\//.test(r.url())) dataCalls.push(r.url());
    });
    await page.goto('/host/');
    await expect(page.getByLabel('Email')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send sign-in link' })).toBeVisible();
    await expect(page.getByText('Ana')).toHaveCount(0);
    expect(dataCalls).toEqual([]);
    expect(await page.locator('meta[name=robots]').getAttribute('content')).toContain('noindex');

    await page.getByLabel('Email').fill('someone@example.test');
    await page.getByRole('button', { name: 'Send sign-in link' }).click();
    await expect(page.getByText('Check your email for a sign-in link.')).toBeVisible();
  });

  test('S3.1 magic link return: the hash session is read and cleared', async ({ page, mock }) => {
    await mock.seed(SEED);
    await page.goto('/host/#access_token=test-host&refresh_token=test-refresh&expires_in=3600&token_type=bearer');
    await expect(page.getByRole('heading', { name: 'Halolidays 2026' })).toBeVisible();
    expect(new URL(page.url()).hash).toBe('');
  });

  test('S3.3 not the host or no account: nothing readable', async ({ page, mock, request, signInAs }) => {
    await mock.seed(SEED);
    // Direct API calls
    const anon = await request.get(`${MOCK}/rest/v1/rsvps?year=eq.2026`, { headers: { apikey: 'local-test-key' } });
    expect(anon.status()).toBe(401);
    const guest = await request.get(`${MOCK}/rest/v1/rsvps?year=eq.2026`, {
      headers: { apikey: 'local-test-key', Authorization: 'Bearer test-guest' },
    });
    expect(await guest.json()).toEqual([]);
    // Page as a signed-in non-host
    await signInAs(hostSession({ access_token: 'test-guest' }));
    await page.goto('/host/');
    await expect(page.getByText("This account isn't a host.")).toBeVisible();
    await expect(page.getByText('Ana')).toHaveCount(0);
  });

  test('S3.2 / S3.4 / S3.7 totals and replies for 2026; delete a junk reply after confirm', async ({ page, mock, signInAs }) => {
    await mock.seed(SEED);
    await signInAs(hostSession());
    await page.goto('/host/');

    await expect(stats(page)).toHaveText(['23', '2', '1']);
    await expect(page.getByText('people going')).toBeVisible();
    await expect(page.getByText('people maybe')).toBeVisible();
    await expect(page.getByText("household can't go")).toBeVisible();

    const table = page.locator('table.host-replies');
    await expect(table.locator('thead th')).toHaveText(['Name', 'Answer', 'Party size', 'Note', 'Time', '']);
    await expect(table.locator('tbody tr')).toHaveCount(4);
    await expect(table.locator('tbody tr').first().locator('td').nth(0)).toHaveText('Ana');
    await expect(table.locator('tbody tr').first().locator('td').nth(1)).toHaveText('Going');
    await expect(table.locator('tbody tr').first().locator('td').nth(2)).toHaveText('3');
    await expect(table.locator('tbody tr').first().locator('td').nth(3)).toHaveText('No nuts');
    await expect(table.locator('tbody tr').first().locator('td').nth(4)).toHaveText(/\w{3} \d{1,2}, \d{1,2}:\d{2} [AP]M/);
    // S3.7 2027 data is not on the 2026 page
    await expect(page.getByText('Next Year')).toHaveCount(0);
    await expect(page.getByText('Future cake')).toHaveCount(0);

    // S3.4 dismissing the confirm keeps it
    page.once('dialog', (d) => d.dismiss());
    await page.getByRole('button', { name: 'Delete reply from Junk' }).click();
    await expect(table.locator('tbody tr')).toHaveCount(4);

    page.once('dialog', (d) => {
      expect(d.message()).toBe('Delete the reply from Junk?');
      void d.accept();
    });
    await page.getByRole('button', { name: 'Delete reply from Junk' }).click();
    await expect(page.getByText('Reply deleted.')).toBeVisible();
    await expect(table.locator('tbody tr')).toHaveCount(3);
    await expect(stats(page)).toHaveText(['3', '2', '1']);
    expect((await mock.rows('rsvps')).map((r) => r.name)).toEqual(['Ana', 'Bo', 'Cy']);
    expect(await mock.rows('rsvps', 2027)).toHaveLength(1);
  });

  test('S3.5 host edits and deletes dishes; the guest page reflects it on next load', async ({ page, browser, mock, signInAs }) => {
    await mock.seed(SEED);
    await signInAs(hostSession());
    await page.goto('/host/');
    const dishes = page.locator('table.host-dishes');
    await expect(dishes.locator('tbody tr')).toHaveCount(2);

    await page.getByRole('button', { name: 'Edit Tamales' }).click();
    await dishes.getByLabel('Dish').fill('Pork tamales');
    await dishes.getByLabel('Name').fill('Ana M');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Dish saved.')).toBeVisible();
    await expect(dishes.locator('tbody tr').first()).toContainText('Pork tamales');

    page.once('dialog', (d) => void d.accept());
    await page.getByRole('button', { name: 'Delete Pie, apple' }).click();
    await expect(page.getByText('Dish deleted.')).toBeVisible();
    await expect(dishes.locator('tbody tr')).toHaveCount(1);

    const guestCtx = await browser.newContext();
    const guest = await guestCtx.newPage();
    await guest.goto('/2026/');
    await expect(guest.locator('#food .dish-row')).toHaveText([/Ana M\s*Pork tamales/]);
    await guestCtx.close();
  });

  test('S3.6 Download gives a CSV of replies and a CSV of food', async ({ page, mock, signInAs }) => {
    await mock.seed(SEED);
    await signInAs(hostSession());
    await page.goto('/host/');
    await expect(stats(page)).toHaveCount(3);

    const [replies] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download replies CSV' }).click(),
    ]);
    expect(replies.suggestedFilename()).toBe('halolidays-2026-replies.csv');
    const rcsv = fs.readFileSync(/** @type {string} */ (await replies.path()), 'utf8');
    const rlines = rcsv.replace(/^\uFEFF/, '').trim().split('\r\n');
    expect(rlines[0]).toBe('Name,Answer,Party size,Note,Replied (Pacific),Last changed (Pacific)');
    expect(rlines).toHaveLength(5);
    expect(rlines[1]).toMatch(/^Ana,Going,3,No nuts,\d{4}-\d{2}-\d{2} \d{2}:\d{2},/);
    expect(rlines[4]).toMatch(/^Junk,Going,20,'=cmd\(\),/);
    expect(rcsv).not.toContain('Next Year');

    const [foodDl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download food CSV' }).click(),
    ]);
    expect(foodDl.suggestedFilename()).toBe('halolidays-2026-food.csv');
    const fcsv = fs.readFileSync(/** @type {string} */ (await foodDl.path()), 'utf8');
    const flines = fcsv.replace(/^\uFEFF/, '').trim().split('\r\n');
    expect(flines[0]).toBe('Name,Dish,Added (Pacific),Last changed (Pacific)');
    expect(flines[1]).toMatch(/^Ana,Tamales,/);
    expect(flines[2]).toMatch(/^Bo,"Pie, apple",/);
    expect(flines).toHaveLength(3);
  });

  test('S3.7 / S3 edge: no data yet shows zeros and "No replies yet."', async ({ page, signInAs }) => {
    await signInAs(hostSession());
    await page.goto('/host/');
    await expect(stats(page)).toHaveText(['0', '0', '0']);
    await expect(page.getByText('No replies yet.')).toBeVisible();
    await expect(page.getByText('No dishes yet.')).toBeVisible();
  });

  test('S3 edge: an expired session refreshes; a dead one returns to sign-in', async ({ page, mock, signInAs }) => {
    await mock.seed(SEED);
    await signInAs(hostSession({ expires_in_ms: -60_000 }));
    await page.goto('/host/');
    await expect(stats(page)).toHaveText(['23', '2', '1']);

    await page.evaluate(() =>
      sessionStorage.setItem(
        'halolidays:host',
        JSON.stringify({ access_token: 'expired', refresh_token: 'revoked', expires_at: Date.now() + 3600e3 }),
      ),
    );
    // Session ends mid edit: the edit is not saved and the sign-in prompt returns.
    await page.getByRole('button', { name: 'Edit Tamales' }).click();
    await page.locator('table.host-dishes').getByLabel('Dish').fill('Changed');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Your session ended. Sign in again.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send sign-in link' })).toBeVisible();
    expect((await mock.rows('dishes'))[0].dish).toBe('Tamales');
  });

  test('S3 edge: sign out returns to the prompt', async ({ page }) => {
    await page.goto('/host/');
    await page.evaluate(() =>
      sessionStorage.setItem(
        'halolidays:host',
        JSON.stringify({ access_token: 'test-host', refresh_token: 'test-refresh', expires_at: Date.now() + 3600e3 }),
      ),
    );
    await page.reload();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('button', { name: 'Send sign-in link' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Send sign-in link' })).toBeVisible();
  });

  test('S3 edge: on a phone the table scrolls sideways and totals stay on top', async ({ page, mock, signInAs }, info) => {
    test.skip(info.project.name !== 'iphone', 'phone layout only');
    await mock.seed(SEED);
    await signInAs(hostSession());
    await page.goto('/host/');
    const wrap = page.locator('.table-wrap').first();
    await expect(wrap).toBeVisible();
    const { scrollW, clientW, overflow } = await wrap.evaluate((el) => ({
      scrollW: el.scrollWidth,
      clientW: el.clientWidth,
      overflow: getComputedStyle(el).overflowX,
    }));
    expect(overflow).toBe('auto');
    expect(scrollW).toBeGreaterThan(clientW);
    // Page itself does not scroll sideways.
    const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(pageOverflow).toBeLessThanOrEqual(0);
    const totalsBox = await page.locator('.host-totals').boundingBox();
    const tableBox = await wrap.boundingBox();
    expect(totalsBox && tableBox && totalsBox.y < tableBox.y).toBe(true);
  });

  test('JavaScript off: host page says it needs JavaScript', async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.goto('/host/');
    expect(await page.locator('noscript').count()).toBe(1);
    expect(await page.content()).toContain('The host page needs JavaScript.');
    await ctx.close();
  });
});
