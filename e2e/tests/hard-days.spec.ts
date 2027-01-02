import { expect, test } from '@playwright/test';
import { ar, dbValue, mailCode, openCart, readyStore, signIn, signUp, STORE, toTestApi, unique, waCode } from './lib';

// What goes wrong on a real day: a forgotten password, a new email, a file of orders, a connection
// that drops while saving, and a buyer who left the cart and comes back from another phone.

const inside = (page: import('@playwright/test').Page) => expect(page.getByRole('link', { name: ar('الطلبات') }).first()).toBeVisible({ timeout: 20_000 });

test('a forgotten password is replaced with a code, and the old one stops working', async ({ page }) => {
  const owner = await signUp(page);
  await inside(page);
  const old = await waCode(owner.phone);
  await page.context().clearCookies();
  await page.goto('/');
  await page.getByRole('button', { name: ar('نسيت كلمة المرور؟') }).click();
  await page.locator('input[type="tel"]').fill(owner.phone);
  await page.getByRole('button', { name: ar('إرسال الكود') }).click();
  await page.locator('input[autocomplete="one-time-code"]').fill(await waCode(owner.phone, old));
  await page.locator('input[type="password"]').fill('Another-pass-456');
  await page.getByRole('button', { name: ar('تغيير كلمة المرور') }).click();
  await expect(page.getByRole('button', { name: ar('نسيت كلمة المرور؟') })).toBeVisible();

  const refused = page.waitForResponse((r) => r.url().includes('/auth/login'));
  await signIn(page, owner.phone, owner.password);
  expect((await refused).status()).toBe(401);
  await signIn(page, owner.phone, 'Another-pass-456');
  await inside(page);
});

test('the account email changes only with the right password and the code sent to it', async ({ page }) => {
  const owner = await signUp(page);
  await inside(page);
  await page.goto('/settings/profile');
  const email = `${unique('new-')}@e2e.test`;
  const card = page.locator('section').filter({ has: page.getByRole('heading', { name: ar('تغيير البريد الإلكتروني') }) }).last();
  const save = card.getByRole('button', { name: ar('إرسال كود التأكيد') });
  await card.locator('input[type="email"]').fill(email);
  await card.locator('input[type="password"]').fill('not-the-password');
  const refused = page.waitForResponse((r) => r.url().includes('/auth/email/change'));
  await save.click();
  expect((await refused).status()).toBe(422);
  expect(dbValue(`SELECT email FROM users WHERE email = '${owner.email}'`)).toBe(owner.email);
  await card.locator('input[type="password"]').fill(owner.password);
  await page.waitForTimeout(700); // the save button takes a press within 0.6 s of another as one
  await save.click();
  const code = card.locator('input[inputmode="numeric"]');
  await code.fill(await mailCode(email));
  expect(dbValue(`SELECT count(*) FROM users WHERE email = '${email}'`)).toBe('0');
  await card.getByRole('button', { name: ar('تأكيد البريد الإلكتروني') }).click();
  await expect(code).toHaveCount(0);
  await expect(page.getByText(email).first()).toBeVisible();
  await expect.poll(() => dbValue(`SELECT count(*) FROM users WHERE email = '${email}'`)).toBe('1');
});

test('a file of orders is read, its bad line is told, and a lost answer never makes a second order', async ({ page }) => {
  const s = await readyStore();
  const rates = { القاهرة: { ships: true, price: 60, areas: [{ name: 'الدقي', price: 50 }] } }; // no price of its own: not shipped to
  expect((await s.call('PUT', `/admin/integrations/${s.carrierId}/settings`, { enabled: true, settings: { companyName: 'شركة الاختبار', rates } })).status).toBe(200);
  await signIn(page, s.phone);
  await inside(page);
  await page.goto('/orders');
  const file = [
    'اسم العميل,الموبايل,المحافظة,المنطقة,العنوان,المنتج,المتغير,الكمية,سعر القطعة,سعر الشحن,ملاحظات,رقم الطلب في الملف',
    'منى أحمد,01012345678,القاهرة,الدقي,شارع التحرير,حقيبة,,2,200,50,,1',
    'رقم ناقص,0101234,القاهرة,الدقي,شارع التحرير,حقيبة,,1,200,50,,2',
  ].join('\n');
  const count = () => dbValue(`SELECT count(*) FROM orders o JOIN tenants t ON t.id = o.tenant_id WHERE t.slug = '${s.slug}'`);
  const window = page.getByRole('dialog');
  const bring = async () => {
    await page.getByRole('button', { name: ar('استيراد من ملف') }).click();
    await window.locator('input[type="file"]').setInputFiles({ name: 'orders.csv', mimeType: 'text/csv', buffer: Buffer.from(file) });
    await expect(window.getByText(ar('لن يُحفظ')).first()).toBeVisible();
    await window.locator('footer').getByRole('button', { name: /^حفظ/ }).click();
    await expect(window.getByRole('button', { name: 'تم', exact: true })).toBeVisible({ timeout: 20_000 });
  };

  // The server makes the order, and its answer is lost on the way.
  await page.route('**/api/v1/admin/orders', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    expect((await route.fetch()).status()).toBe(201);
    await route.abort('connectionreset');
  });
  await bring();
  await expect(window.getByText(ar('تعذّر الاتصال بالخادم')).first()).toBeVisible();
  expect(count()).toBe('1');
  await window.getByRole('button', { name: 'تم', exact: true }).click();
  await expect(window).toHaveCount(0);

  await page.unroute('**/api/v1/admin/orders');
  await bring();
  await expect(window.getByText(ar('تعذّر')).first()).toHaveCount(0);
  expect(count()).toBe('1');
});

test('with no connection the save is refused, what was typed stays, and it saves once the connection is back', async ({ page }) => {
  const owner = await signUp(page);
  await inside(page);
  await page.goto('/settings/profile');
  const email = `${unique('back-')}@e2e.test`;
  const card = page.locator('section').filter({ has: page.getByRole('heading', { name: ar('تغيير البريد الإلكتروني') }) }).last();
  await card.locator('input[type="email"]').fill(email);
  await card.locator('input[type="password"]').fill(owner.password);
  await page.context().setOffline(true);
  await card.getByRole('button', { name: ar('إرسال كود التأكيد') }).click();
  await expect(page.getByText(ar('تعذّر الاتصال بالخادم')).first()).toBeVisible();
  await expect(card.locator('input[type="email"]')).toHaveValue(email);
  await page.context().setOffline(false);
  await page.waitForTimeout(700); // the save button takes a press within 0.6 s of another as one
  await card.getByRole('button', { name: ar('إرسال كود التأكيد') }).click();
  await card.locator('input[inputmode="numeric"]').fill(await mailCode(email));
  await card.getByRole('button', { name: ar('تأكيد البريد الإلكتروني') }).click();
  await expect.poll(() => dbValue(`SELECT count(*) FROM users WHERE email = '${email}'`)).toBe('1');
});

test('the link in a cart reminder opens the same cart on another phone', async ({ page, browser }) => {
  const s = await openCart(page);
  await expect(page.getByText('حقيبة').first()).toBeVisible();
  const token = dbValue(`SELECT recovery_token FROM storefront_carts WHERE id = '${s.cartId}'`);
  expect(token).toMatch(/^[0-9a-f]{32}$/);
  const phone = await (await browser.newContext({ viewport: { width: 375, height: 812 } })).newPage();
  await toTestApi(phone);
  await phone.goto(`${STORE}/${s.slug}/cart?cart=${token}`);
  await expect(phone.getByText('حقيبة').first()).toBeVisible({ timeout: 20_000 });
  await expect(phone).not.toHaveURL(/cart=/); // the link's secret does not stay in the address
  await phone.context().close();
});
