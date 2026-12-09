// Story 1: Guest RSVPs, from the guest's side against the mock API.
import { test, expect, withRsvpBy } from './helpers.js';

/** @param {import('@playwright/test').Page} page */
const rsvp = (page) => page.locator('#rsvp');

test.describe('Story 1: guest RSVP', () => {
  test('reply, see confirmation, reload to the saved reply, change it without duplicating', async ({ page, mock }) => {
    await page.goto('/2026/');
    const section = rsvp(page);
    await section.scrollIntoViewIfNeeded();

    // S1.1 the form
    await expect(section.getByLabel('Your name')).toBeVisible();
    await expect(section.getByLabel('Going')).toBeVisible();
    await expect(section.getByLabel('Maybe')).toBeVisible();
    await expect(section.getByLabel("Can't go")).toBeVisible();
    await expect(section.getByLabel('How many people, including you?')).toBeVisible();
    await expect(section.getByLabel('Note (optional)')).toBeVisible();

    // S1.2 send and confirm (S1 edge: accents, apostrophes, emoji saved as typed)
    const name = "Zoë O'Brien 🎄";
    await section.getByLabel('Your name').fill(name);
    await section.getByLabel('Going').check();
    await section.getByLabel('How many people, including you?').fill('3');
    await section.getByLabel('Note (optional)').fill('We will bring a high chair.');
    await section.getByRole('button', { name: 'Send' }).click();
    await expect(section.getByText('Thanks! Your reply is saved.')).toBeVisible();
    await expect(section.getByText('Going, 3 people')).toBeVisible();
    await expect(section.getByText(name)).toBeVisible();

    let rows = await mock.rows('rsvps');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name, answer: 'going', party_size: 3, note: 'We will bring a high chair.' });

    // S1.5 reopen: saved reply with Change reply, no blank form
    await page.reload();
    await expect(section.getByText('You already replied.')).toBeVisible();
    await expect(section.getByText('Going, 3 people')).toBeVisible();
    await expect(section.getByLabel('Your name')).toHaveCount(0);

    // S1.6 change updates, not duplicates
    await section.getByRole('button', { name: 'Change reply' }).click();
    await expect(section.getByLabel('Your name')).toHaveValue(name);
    await section.getByLabel('Maybe').check();
    await section.getByLabel('How many people, including you?').fill('2');
    await section.getByRole('button', { name: 'Send' }).click();
    await expect(section.getByText('Maybe, 2 people')).toBeVisible();

    rows = await mock.rows('rsvps');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ answer: 'maybe', party_size: 2 });
  });

  test("S1.3 Can't go hides party size and saves 0", async ({ page, mock }) => {
    await page.goto('/2026/');
    const section = rsvp(page);
    await section.getByLabel('Your name').fill('Sam');
    await section.getByLabel("Can't go").check();
    await expect(section.getByLabel('How many people, including you?')).toBeHidden();
    await section.getByRole('button', { name: 'Send' }).click();
    await expect(section.getByText('Thanks! Your reply is saved.')).toBeVisible();
    await expect(section.locator('[data-summary]')).toHaveText("Can't go");
    const rows = await mock.rows('rsvps');
    expect(rows).toMatchObject([{ name: 'Sam', answer: 'cant', party_size: 0 }]);
  });

  test('S1.4 empty fields or out-of-range size: nothing saved, short field errors', async ({ page, mock }) => {
    await page.goto('/2026/');
    const section = rsvp(page);
    await section.getByRole('button', { name: 'Send' }).click();
    await expect(section.getByText('Add your name.')).toBeVisible();
    await expect(section.getByText('Pick an answer.')).toBeVisible();

    await section.getByLabel('Your name').fill('Sam');
    await section.getByLabel('Going').check();
    await section.getByLabel('How many people, including you?').fill('21');
    await section.getByRole('button', { name: 'Send' }).click();
    await expect(section.getByText('Party size is 1 to 20.')).toBeVisible();
    await expect(section.getByText('Add your name.')).toBeHidden();
    expect(await mock.rows('rsvps')).toHaveLength(0);
  });

  test('S1.7 save fails: error with Try again, typed answers stay, retry saves', async ({ page, mock }) => {
    await page.goto('/2026/');
    const section = rsvp(page);
    await expect(section.getByLabel('Your name')).toBeVisible();
    await section.getByLabel('Your name').fill('Sam');
    await section.getByLabel('Going').check();
    await section.getByLabel('How many people, including you?').fill('4');
    await section.getByLabel('Note (optional)').fill('Running late');
    await mock.fail(500, 1);
    await section.getByRole('button', { name: 'Send' }).click();
    await expect(section.getByText("Couldn't send your reply. Check your connection.")).toBeVisible();
    await expect(section.getByLabel('Your name')).toHaveValue('Sam');
    await expect(section.getByLabel('Going')).toBeChecked();
    await expect(section.getByLabel('How many people, including you?')).toHaveValue('4');
    await expect(section.getByLabel('Note (optional)')).toHaveValue('Running late');
    expect(await mock.rows('rsvps')).toHaveLength(0);

    await section.getByRole('button', { name: 'Try again' }).click();
    await expect(section.getByText('Going, 4 people')).toBeVisible();
    expect(await mock.rows('rsvps')).toHaveLength(1);
  });

  test('S1.7 offline: error with Try again', async ({ page, context }) => {
    await page.goto('/2026/');
    const section = rsvp(page);
    await section.getByLabel('Your name').fill('Sam');
    await section.getByLabel("Can't go").check();
    await context.setOffline(true);
    await section.getByRole('button', { name: 'Send' }).click();
    await expect(section.getByRole('button', { name: 'Try again' })).toBeVisible();
    await context.setOffline(false);
    await section.getByRole('button', { name: 'Try again' }).click();
    await expect(section.getByText('Thanks! Your reply is saved.')).toBeVisible();
  });

  test('S1.8 after the reply-by date the form works and shows the due notice', async ({ page, mock }) => {
    await withRsvpBy(page, '2026-12-01');
    await page.clock.setFixedTime(new Date('2026-12-20T12:00:00'));
    await page.goto('/2026/');
    const section = rsvp(page);
    await expect(section.getByText('Replies were due December 1, 2026.')).toBeVisible();
    await section.getByLabel('Your name').fill('Late Larry');
    await section.getByLabel("Can't go").check();
    await section.getByRole('button', { name: 'Send' }).click();
    await expect(section.getByText('Thanks! Your reply is saved.')).toBeVisible();
    expect(await mock.rows('rsvps')).toHaveLength(1);
  });

  test('S1 edge: double tap on Send saves one reply', async ({ page, mock }) => {
    await page.goto('/2026/');
    const section = rsvp(page);
    await section.getByLabel('Your name').fill('Sam');
    await section.getByLabel("Can't go").check();
    await section.getByRole('button', { name: 'Send' }).dblclick();
    await expect(section.getByText('Thanks! Your reply is saved.')).toBeVisible();
    expect(await mock.rows('rsvps')).toHaveLength(1);
  });

  test('S1 edge: note capped at 300 with a counter', async ({ page }) => {
    await page.goto('/2026/');
    const note = rsvp(page).getByLabel('Note (optional)');
    await note.fill('x'.repeat(320));
    await expect(note).toHaveValue('x'.repeat(300));
    await expect(rsvp(page).getByText('300/300')).toBeVisible();
  });

  test('S1 edge: same name from two devices is saved as two replies', async ({ browser, mock }) => {
    for (let i = 0; i < 2; i++) {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      await page.goto('/2026/');
      const section = rsvp(page);
      await section.getByLabel('Your name').fill('Pat Lee');
      await section.getByLabel('Going').check();
      await section.getByLabel('How many people, including you?').fill('2');
      await section.getByRole('button', { name: 'Send' }).click();
      await expect(section.getByText('Thanks! Your reply is saved.')).toBeVisible();
      await ctx.close();
    }
    const rows = await mock.rows('rsvps');
    expect(rows.map((r) => r.name)).toEqual(['Pat Lee', 'Pat Lee']);
  });

  test('S1 edge: clearing browser data means a new reply makes a new row', async ({ page, context, mock }) => {
    await page.goto('/2026/');
    const section = rsvp(page);
    await section.getByLabel('Your name').fill('Sam');
    await section.getByLabel("Can't go").check();
    await section.getByRole('button', { name: 'Send' }).click();
    await expect(section.getByText('Thanks! Your reply is saved.')).toBeVisible();
    await context.clearCookies();
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(section.getByLabel('Your name')).toBeVisible();
    await expect(section.getByText('You already replied.')).toHaveCount(0);
    await section.getByLabel('Your name').fill('Sam');
    await section.getByLabel("Can't go").check();
    await section.getByRole('button', { name: 'Send' }).click();
    await expect(section.getByText('Thanks! Your reply is saved.')).toBeVisible();
    expect(await mock.rows('rsvps')).toHaveLength(2);
  });

  test('S1 edge: JavaScript off shows the text fallback', async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.goto('/2026/');
    expect(await page.locator('#rsvp noscript').count()).toBe(1);
    const html = await page.locator('#rsvp').innerHTML();
    expect(html).toContain('Text [RSVP PHONE] to reply.');
    await expect(page.locator('#rsvp form')).toHaveCount(0);
    await ctx.close();
  });

  test('no CSP violations or script errors on the invite page', async ({ page }) => {
    /** @type {string[]} */
    const errors = [];
    page.on('console', (m) => {
      // Ignore web fonts (no network here) and the documented [SUPABASE URL] placeholder in the CSP.
      if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)\.com|'\[SUPABASE'|'URL\]'/.test(m.text())) errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/2026/');
    await expect(rsvp(page).getByLabel('Your name')).toBeVisible();
    await expect(page.locator('#food').getByRole('button', { name: 'Add a dish' })).toBeVisible();
    expect(errors).toEqual([]);
  });
});
