import { execSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { ar, openCart, signUp, uniquePhone } from './lib';

test('a discount code typed in the store lowers the order, and a wrong one is refused', async ({ page }) => {
  const s = await openCart(page);
  const code = await s.call('POST', '/admin/discounts', { code: 'TEST10', type: 'percent', value: 10, active: true });
  expect(code.status, await code.clone().text()).toBe(201);

  await page.getByRole('button', { name: ar('متابعة إلى بيانات التوصيل') }).click();
  await page.locator('#checkout-name').fill('منى أحمد');
  await page.locator('#checkout-phone').fill(uniquePhone());
  await page.locator('#checkout-governorate').fill('القاهرة');
  await page.getByRole('option', { name: ar('القاهرة') }).click();
  await page.locator('#checkout-area').fill('الدقي');
  await page.getByRole('option', { name: ar('الدقي') }).click();
  await page.locator('#checkout-address').fill('شارع التحرير عمارة 5');
  await page.getByRole('button', { name: ar('متابعة إلى طريقة الدفع') }).click();

  await page.getByRole('button', { name: ar('إضافة كود خصم') }).click();
  const box = page.locator('#checkout-coupon');
  await box.fill('NOPE');
  await page.getByRole('button', { name: 'تطبيق', exact: true }).click();
  await expect(box).toHaveAttribute('aria-invalid', 'true');
  await box.fill('test10');
  await page.getByRole('button', { name: 'تطبيق', exact: true }).click();
  await expect(page.getByText(ar('تم تطبيق كود الخصم'))).toBeVisible();
  await page.getByRole('button', { name: 'تأكيد الطلب', exact: true }).click();
  await expect(page.getByText(/OR-\d+/).first()).toBeVisible({ timeout: 20_000 });

  // One bag 200, less 10%, and 50 for shipping to Dokki.
  const [o] = (await (await s.call('GET', '/admin/orders?page=1&limit=30')).json()).orders;
  expect(o.total).toBe(230);
  const [d] = (await (await s.call('GET', '/admin/discounts')).json()).data;
  expect(d.used).toBe(1);

  // The order becomes two bags: 400, less 10% of the new amount, and the same shipping.
  const edited = await s.call('PUT', `/admin/orders/${o.id}`, {
    customerName: o.customerName, customerPhone: o.customerPhone, customerGovernorate: o.customerGovernorate, customerArea: o.customerArea,
    customerAddress: o.customerAddress, shippingFee: o.shippingFee, items: [{ ...o.items[0], quantity: 2 }],
  });
  expect(edited.status, await edited.clone().text()).toBe(200);
  expect((await edited.json()).data.total).toBe(410);
});

test('an ended free week closes the dashboard, and a renewed plan opens it again', async ({ page }) => {
  const owner = await signUp(page);
  const menu = page.getByRole('link', { name: ar('الطلبات') }).first();
  await expect(menu).toBeVisible({ timeout: 20_000 });
  const paidUntil = (when: string) => execSync(`docker exec pg psql -U postgres -d coco_e2e -qc "UPDATE tenants SET paid_until = NOW() ${when} WHERE slug = '${owner.slug}'"`);

  paidUntil("- INTERVAL '1 hour'");
  await page.reload();
  await expect(page.getByRole('heading', { name: ar('انتهت التجربة المجانية') })).toBeVisible({ timeout: 20_000 });
  await expect(menu).toHaveCount(0);

  paidUntil("+ INTERVAL '90 days'");
  await page.reload();
  await expect(menu).toBeVisible({ timeout: 20_000 });
});
