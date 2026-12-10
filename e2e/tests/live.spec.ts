import { expect, test } from '@playwright/test';
import { apiStore, ar, unique, uniquePhone } from './lib';

// L8 (2026-12-10): a record added from somewhere else (the API here, another device for a merchant)
// shows on the open list page by itself, with no reload.
test('lists follow changes made elsewhere without a reload', async ({ page }) => {
  test.setTimeout(180_000);
  const s = await apiStore();
  await page.goto('/');
  await page.locator('input[type="tel"]').fill(s.phone);
  await page.locator('input[type="password"]').fill('Strong-pass-123');
  await page.getByRole('button', { name: ar('تسجيل الدخول') }).click();
  await expect(page.getByRole('link', { name: ar('الطلبات') }).first()).toBeVisible({ timeout: 20_000 });

  const name = unique('حي-');
  const code = unique('LIVE').toUpperCase();
  const cases: { path: string; create: () => Promise<Response>; shows: string }[] = [
    { path: '/categories', create: () => s.call('POST', '/admin/categories', { name }), shows: name },
    {
      path: '/products',
      create: () =>
        s.call('POST', '/admin/products', {
          name: `${name}-منتج`,
          code: unique('LV-'),
          category: '',
          status: 'published',
          variants: [{ name: 'افتراضي', sku: unique('LV-'), price: 100, stock: 5 }],
        }),
      shows: `${name}-منتج`,
    },
    {
      path: '/customers',
      create: () => s.call('POST', '/admin/customers', { name: `${name}-عميل`, phone: uniquePhone(), governorate: 'القاهرة', address: 'شارع التحرير' }),
      shows: `${name}-عميل`,
    },
    { path: '/discounts', create: () => s.call('POST', '/admin/discounts', { code, type: 'percent', value: 10, active: true }), shows: code },
  ];
  for (const c of cases) {
    await page.goto(c.path);
    await expect(page.locator('h1').first()).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(1500); // the live line is open
    const res = await c.create();
    expect(res.status, `${c.path}: ${await res.clone().text()}`).toBeLessThan(300);
    await expect(page.getByText(c.shows).first(), `${c.path} did not show the new record by itself`).toBeVisible({ timeout: 15_000 });
  }
});
