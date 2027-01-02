import { expect, test } from '@playwright/test';
import { ar, order, readyStore, uniquePhone } from './lib';

test('a team member sees only the buttons and pages they may use', async ({ page }) => {
  const store = await readyStore();
  const created = await store.call('POST', '/admin/orders', { ...order, carrier: store.carrierId });
  expect(created.status, await created.clone().text()).toBe(201);
  const { data } = await created.json();
  const phone = uniquePhone();
  const member = await store.call('POST', '/admin/team/members', { name: 'عضو يرى فقط', phone, password: 'Member-pass-123', permissions: ['orders.view'] });
  expect(member.status, await member.clone().text()).toBeLessThan(300);

  await page.goto('/');
  await page.locator('input[type="tel"]').fill(phone);
  await page.locator('input[type="password"]').fill('Member-pass-123');
  await page.locator('button[type="submit"]').click();

  // Home: the newest orders, and no refusal where the figures would be.
  await expect(page.getByText(data.orderNumber).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(ar('ليست لديك صلاحية'))).toHaveCount(0);

  await page.goto('/orders');
  await expect(page.getByText(data.orderNumber).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: ar('إنشاء طلب') })).toHaveCount(0);
  await expect(page.getByRole('button', { name: ar('حذف الطلب') })).toHaveCount(0);

  await page.goto(`/orders/${data.id}`);
  await expect(page.getByText(ar('الخطوة التالية تحتاج صلاحية من مالك المتجر.')).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: ar('إلغاء الطلب') })).toHaveCount(0);

  // An address typed by hand: the edit page falls back to the order, the rest says why.
  await page.goto(`/orders/${data.id}/edit`);
  await expect(page).toHaveURL(new RegExp(`/orders/${data.id}$`), { timeout: 20_000 });
  for (const path of ['/orders/new', '/customers', '/collections', '/team/new']) {
    await page.goto(path);
    await expect(page.getByText(ar('لا توجد صلاحية لفتح هذه الصفحة'))).toBeVisible({ timeout: 20_000 });
  }
  // The settings show only what every member has: their own account and this device.
  await page.goto('/settings/store');
  await expect(page.getByRole('navigation', { name: ar('كل الإعدادات') }).getByRole('button')).toHaveCount(2, { timeout: 20_000 });
});
