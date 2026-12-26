import { expect, test } from '@playwright/test';
import { ar, readyStore, signUp } from './lib';

const STORE = process.env.STORE_URL || 'http://127.0.0.1:4174';

// The screen stays steady (owner, 2026-12-25: text looked redrawn on every move): a tab of the same
// page keeps the page's own element, and a page enters as one piece, not block by block.
test('moving inside the dashboard never rebuilds or redraws the open page', async ({ page }) => {
  await signUp(page);
  await expect(page.getByRole('link', { name: ar('الطلبات') }).first()).toBeVisible({ timeout: 20_000 });
  await page.goto('/customers');
  const frame = page.locator('[data-page-frame][data-settled]');
  await expect(frame).toBeVisible({ timeout: 20_000 });
  await frame.evaluate((el) => el.setAttribute('data-test-same', ''));
  await page.getByRole('navigation', { name: ar('أقسام العملاء') }).getByRole('button').nth(1).click();
  await expect(page).toHaveURL(/\/customers.+/);
  await expect(page.locator('[data-page-frame][data-test-same]')).toBeVisible();

  // Blocks fading alone while the next page enters.
  await page.evaluate(() => {
    const w = window as unknown as { fades: number };
    w.fades = 0;
    document.addEventListener('transitionrun', (e) => {
      const frame = (e.target as Element).closest?.('[data-page-frame]');
      if (e.propertyName === 'opacity' && frame && !frame.hasAttribute('data-settled')) w.fades++;
    });
  });
  await page.getByRole('link', { name: ar('المنتجات') }).first().click();
  await expect(page).toHaveURL(/\/products/);
  await expect(frame).toBeVisible();
  await expect(page.locator('[data-test-same]')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { fades: number }).fades)).toBe(0);
});

test('the store asks for its font with the page and draws with it', async ({ page }) => {
  const s = await readyStore();
  await page.route('**/api/v1/**', async (route) => {
    if (new URL(route.request().url()).pathname.endsWith('/live')) return route.abort();
    const headers = { ...route.request().headers() };
    delete headers.origin;
    const api = process.env.API_URL || 'http://127.0.0.1:8080/api/v1';
    await route.fulfill({ response: await route.fetch({ url: route.request().url().replace(/^.*\/api\/v1/, api), headers }) });
  });
  await page.goto(`${STORE}/${s.slug}/`);
  await expect(page.locator('link[rel="preload"][as="font"]')).toHaveCount(2);
  await expect(page.locator('[data-coco-part="main"]')).toBeVisible({ timeout: 20_000 });
  const loaded = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').length);
  expect(loaded).toBe(2);
});
