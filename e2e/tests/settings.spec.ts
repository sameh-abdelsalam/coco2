import { expect, test, type Page } from '@playwright/test';
import { ar, signUp } from './lib';

const STORE = process.env.STORE_URL || 'http://127.0.0.1:4174';

const step = (page: Page, title: string) => page.locator('section').filter({ has: page.getByRole('button', { name: title, exact: true }) });

async function save(page: Page, title: string) {
  const saved = page.waitForResponse((r) => r.url().includes('/admin/settings') && r.request().method() !== 'GET');
  await step(page, title).getByRole('button', { name: 'حفظ', exact: true }).click();
  expect((await saved).status()).toBeLessThan(300);
}

// Every settings tab saves its own step, and the value is there after a reload (owner, 2026-12-25: no fake settings).
test('each settings page saves its step and reads it back', async ({ page }) => {
  test.setTimeout(120_000);
  await signUp(page);
  await expect(page.getByRole('link', { name: ar('الطلبات') }).first()).toBeVisible({ timeout: 20_000 });
  const numbers: [string, string][] = [
    ['/products?view=settings&step=stock', '7'],
    ['/returns?view=settings&step=window', '21'],
  ];
  for (const [path, value] of numbers) {
    await page.goto(path);
    const open = page.locator('section').filter({ has: page.locator('button[aria-expanded="true"]') });
    await open.locator('input').first().fill(value);
    const saved = page.waitForResponse((r) => r.url().includes('/admin/settings') && r.request().method() !== 'GET');
    await open.getByRole('button', { name: 'حفظ', exact: true }).click();
    expect((await saved).status(), path).toBeLessThan(300);
    await page.reload();
    await expect(open.locator('input').first(), path).toHaveValue(value, { timeout: 20_000 });
  }
  await page.goto('/suspect-orders/settings?step=flood');
  const flood = page.getByRole('switch', { name: ar('مراجعة موجات الطلبات') });
  await expect(flood).toHaveAttribute('aria-checked', 'true');
  await flood.click();
  const title = await page.locator('button[aria-expanded="true"]').first().getAttribute('aria-label');
  await save(page, title!);
  await page.reload();
  await expect(flood).toHaveAttribute('aria-checked', 'false', { timeout: 20_000 });
});

// What the merchant writes in the store settings is what the customer sees at the end of every page.
test('contact details and accounts saved in the settings show in the store', async ({ page }) => {
  const owner = await signUp(page);
  await expect(page.getByRole('link', { name: ar('الطلبات') }).first()).toBeVisible({ timeout: 20_000 });
  await page.goto('/settings/store?step=contact');
  const contact = step(page, 'بيانات التواصل');
  await contact.locator('input[inputmode="tel"]').first().fill('01012345678');
  await contact.locator('input[inputmode="email"]').fill('hello@store.test');
  await save(page, 'بيانات التواصل');
  await page.goto('/settings/store?step=social');
  await step(page, 'حسابات التواصل الاجتماعي').locator('input').first().fill('facebook.com/teststore');
  await save(page, 'حسابات التواصل الاجتماعي');

  await page.route('**/api/v1/**', async (route) => {
    if (new URL(route.request().url()).pathname.endsWith('/live')) return route.abort();
    const headers = { ...route.request().headers() };
    delete headers.origin; // the test machine's address is not one of the store's
    const api = process.env.API_URL || 'http://127.0.0.1:8080/api/v1';
    await route.fulfill({
      response: await route.fetch({
        url: route
          .request()
          .url()
          .replace(/^.*\/api\/v1/, api),
        headers,
      }),
    });
  });
  await page.goto(`${STORE}/${owner.slug}/`);
  const footer = page.locator('#footer');
  await expect(footer.getByRole('link', { name: '01012345678' })).toHaveAttribute('href', 'tel:01012345678', { timeout: 20_000 });
  await expect(footer.getByRole('link', { name: 'hello@store.test' })).toBeVisible();
  await expect(footer.getByRole('link', { name: 'Facebook' })).toHaveAttribute('href', 'https://facebook.com/teststore');
});
