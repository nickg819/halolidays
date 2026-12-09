// Story 2: Guest signs up to bring food, from the guest's side against the mock API.
import { test, expect } from './helpers.js';

/** @param {import('@playwright/test').Page} page */
const food = (page) => page.locator('#food');
/** @param {import('@playwright/test').Page} page */
const rows = (page) => food(page).locator('.dish-row');

/**
 * @param {import('@playwright/test').Page} page
 * @param {string} name
 * @param {string} dish
 */
async function addDish(page, name, dish) {
  const f = food(page);
  await f.getByRole('button', { name: 'Add a dish' }).click();
  await f.getByLabel('Your first name').fill(name);
  await f.getByLabel('Dish', { exact: true }).fill(dish);
  await f.getByRole('button', { name: 'Add', exact: true }).click();
}

test.describe('Story 2: food signup', () => {
  test('see the list, add a dish with no RSVP, edit and remove my own', async ({ page, mock }) => {
    await mock.seed({
      dishes: [
        { name: 'Ana', dish: 'Tamales' },
        { name: 'Bo', dish: 'Pie' },
        { name: 'Future', dish: 'Next year cake', year: 2027 },
      ],
    });
    await page.goto('/2026/');
    const f = food(page);
    await f.scrollIntoViewIfNeeded();

    // S2.1 every dish with the first name, oldest first; S3.7 other years not shown
    await expect(rows(page)).toHaveText(['Ana Tamales', 'Bo Pie']);
    await expect(f.getByText('Next year cake')).toHaveCount(0);
    // Other guests' dishes have no Edit or Remove
    await expect(rows(page).getByRole('button')).toHaveCount(0);

    // S2.2 / S2.6 add (no RSVP made on this device), appears right away, newest last
    await addDish(page, 'Cy', 'Green salad');
    await expect(rows(page)).toHaveText([/Ana\s*Tamales/, /Bo\s*Pie/, /Cy\s*Green salad/]);
    await expect(f.getByText('Dish added.')).toBeVisible();
    expect((await mock.rows('rsvps')).length).toBe(0);
    expect((await mock.rows('dishes')).map((d) => d.dish)).toEqual(['Tamales', 'Pie', 'Green salad']);

    // S2.3 after reload, my dish shows Edit and Remove; others still don't
    await page.reload();
    const mine = rows(page).filter({ hasText: 'Green salad' });
    await expect(mine.getByRole('button', { name: 'Edit' })).toBeVisible();
    await expect(mine.getByRole('button', { name: 'Remove' })).toBeVisible();
    await expect(rows(page).filter({ hasText: 'Tamales' }).getByRole('button')).toHaveCount(0);

    // Edit changes the dish text
    await mine.getByRole('button', { name: 'Edit' }).click();
    await f.getByLabel("Cy's dish").fill('Kale salad');
    await f.getByRole('button', { name: 'Save' }).click();
    await expect(rows(page).nth(2)).toContainText('Kale salad');
    await page.reload();
    await expect(rows(page).nth(2)).toContainText('Kale salad');

    // Remove takes it off the list
    await rows(page).filter({ hasText: 'Kale salad' }).getByRole('button', { name: 'Remove' }).click();
    await expect(rows(page)).toHaveCount(2);
    await page.reload();
    await expect(rows(page)).toHaveCount(2);
    expect((await mock.rows('dishes')).map((d) => d.dish)).toEqual(['Tamales', 'Pie']);
  });

  test('S2.5 no dishes yet', async ({ page }) => {
    await page.goto('/2026/');
    await expect(food(page).getByText('No dishes yet. Be the first.')).toBeVisible();
    await addDish(page, 'Cy', 'Rolls');
    await expect(food(page).getByText('No dishes yet. Be the first.')).toBeHidden();
  });

  test('S2.4 save fails: error with Try again, typed dish stays, retry saves one', async ({ page, mock }) => {
    await page.goto('/2026/');
    await expect(food(page).getByText('No dishes yet. Be the first.')).toBeVisible();
    await mock.fail(500, 1);
    await addDish(page, 'Cy', 'Rolls');
    const f = food(page);
    await expect(f.getByText("Couldn't save. Check your connection.")).toBeVisible();
    await expect(f.getByLabel('Your first name')).toHaveValue('Cy');
    await expect(f.getByLabel('Dish', { exact: true })).toHaveValue('Rolls');
    await f.getByRole('button', { name: 'Try again' }).click();
    await expect(rows(page)).toHaveText([/Cy\s*Rolls/]);
    expect(await mock.rows('dishes')).toHaveLength(1);
  });

  test('S2 edges: empty or long dish is blocked; double tap saves one', async ({ page, mock }) => {
    await page.goto('/2026/');
    const f = food(page);
    await f.getByRole('button', { name: 'Add a dish' }).click();
    await f.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(f.getByText('Add your name.')).toBeVisible();
    await expect(f.getByText('Add a dish.')).toBeVisible();
    // maxlength stops typing past 80
    await f.getByLabel('Your first name').fill('Cy');
    await f.getByLabel('Dish', { exact: true }).fill('d'.repeat(90));
    await expect(f.getByLabel('Dish', { exact: true })).toHaveValue('d'.repeat(80));
    expect(await mock.rows('dishes')).toHaveLength(0);

    await f.getByLabel('Dish', { exact: true }).fill('Rolls');
    await f.getByRole('button', { name: 'Add', exact: true }).dblclick();
    await expect(rows(page)).toHaveCount(1);
    await page.waitForTimeout(300);
    expect(await mock.rows('dishes')).toHaveLength(1);
  });

  test('S2 edges: same dish from two guests and several dishes from one guest are all kept', async ({ browser, mock }) => {
    for (const who of ['Ana', 'Bo']) {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      await page.goto('/2026/');
      await expect(food(page).getByRole('button', { name: 'Add a dish' })).toBeVisible();
      await addDish(page, who, 'Pie');
      await expect(rows(page).filter({ hasText: who })).toHaveCount(1);
      if (who === 'Bo') {
        await addDish(page, who, 'Salad');
        await expect(rows(page)).toHaveCount(3);
        // Ana's Pie is not editable from Bo's phone.
        await expect(rows(page).filter({ hasText: 'Ana' }).getByRole('button')).toHaveCount(0);
      }
      await ctx.close();
    }
    expect((await mock.rows('dishes')).map((d) => `${d.name} ${d.dish}`)).toEqual(['Ana Pie', 'Bo Pie', 'Bo Salad']);
  });

  test('S2 edge: after clearing browser data the guest can no longer edit their dish', async ({ page }) => {
    await page.goto('/2026/');
    await addDish(page, 'Cy', 'Rolls');
    await expect(rows(page).getByRole('button', { name: 'Edit' })).toBeVisible();
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(rows(page)).toHaveText([/Cy\s*Rolls/]);
    await expect(rows(page).getByRole('button')).toHaveCount(0);
  });

  test('JavaScript off: the food section shows its fallback text', async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.goto('/2026/');
    expect(await page.locator('#food noscript').count()).toBe(1);
    expect(await page.content()).toContain('Turn on JavaScript to see and add dishes.');
    await ctx.close();
  });
});
