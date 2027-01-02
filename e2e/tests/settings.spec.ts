import { expect, test, type Page } from '@playwright/test';
import { ar, signUp } from './lib';

const STORE = process.env.STORE_URL || 'http://127.0.0.1:4174';

const step = (page: Page, title: string) => page.locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true, level: 2 }) });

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
  const numbers: [string, string, string][] = [
    ['/settings/stock', 'تنبيه قرب نفاد المخزون', '7'],
    ['/settings/policy?step=window', 'مدة المرتجع والاستبدال', '21'],
  ];
  for (const [path, title, value] of numbers) {
    await page.goto(path);
    await step(page, title).locator('input').first().fill(value);
    await save(page, title);
    await page.reload();
    await expect(step(page, title).locator('input').first(), path).toHaveValue(value, { timeout: 20_000 });
  }
  await page.goto('/settings/calls?step=flood');
  const flood = page.getByRole('switch', { name: ar('مراجعة موجات الطلبات') });
  await expect(flood).toHaveAttribute('aria-checked', 'true');
  await flood.click();
  await save(page, 'موجات الطلبات غير المعتادة');
  await page.reload();
  await expect(flood).toHaveAttribute('aria-checked', 'false', { timeout: 20_000 });
});

// What needs something first is faded, says what is missing with a button to it, and cannot be saved (owner, 2027-01-02).
test('a setting whose connection is missing is locked and leads to it', async ({ page }) => {
  await signUp(page);
  await expect(page.getByRole('link', { name: ar('الطلبات') }).first()).toBeVisible({ timeout: 20_000 });
  for (const [path, words, label, to] of [
    ['confirmation', 'يجب ربط رقم واتساب', 'ربط رقم واتساب', 'whatsapp'],
    ['carts', 'يجب ربط رقم واتساب', 'ربط رقم واتساب', 'whatsapp'],
    ['templates', 'يجب ربط رقم واتساب', 'ربط رقم واتساب', 'whatsapp'],
    ['comments', 'يجب ربط صفحة فيسبوك', 'ربط الصفحة', 'social'],
    ['events', 'يجب ربط منصة إعلانات', 'ربط منصة', 'platforms'],
    ['audiences', 'يجب ربط حساب الإعلانات', 'ربط حساب الإعلانات', 'platforms'],
    ['upfront', 'يجب تركيب كوكو باي', 'تركيب كوكو باي', 'coco-pay'],
  ]) {
    await page.goto(`/settings/${path}`);
    await expect(page.getByText(ar(words)).first(), path).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: 'حفظ', exact: true }), path).toHaveCount(0);
    await page.getByRole('button', { name: ar(label) }).first().click();
    await expect(page, path).toHaveURL(new RegExp(`/settings/${to}`));
  }
});

// What the merchant writes in the store settings is what the customer sees at the end of every page.
test('contact details and accounts saved in the settings show in the store', async ({ page }) => {
  const owner = await signUp(page);
  await expect(page.getByRole('link', { name: ar('الطلبات') }).first()).toBeVisible({ timeout: 20_000 });
  await page.goto('/settings/store');
  const contact = step(page, 'بيانات المتجر');
  await contact.locator('input[inputmode="tel"]').first().fill('01012345678');
  await contact.locator('input[inputmode="email"]').fill('hello@store.test');
  await contact.locator('input[placeholder="facebook.com/yourstore"]').fill('facebook.com/teststore');
  await save(page, 'بيانات المتجر');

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
