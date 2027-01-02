import { expect, test } from '@playwright/test';
import { ar, order, readyStore, signIn } from './lib';

// The whole way of a transfer, with the real CoCo Pay server (deploy/coco-pay.version): the merchant links a phone
// from the dashboard, the customer opens the payment link and writes the last 4 digits, the phone sends what it read,
// and the order is paid. The phone is played by the same calls the app makes.
const PAY = process.env.COCO_PAY_URL || 'http://127.0.0.1:8100';

const post = async (path: string, body: unknown, key = '', method = 'POST') => {
  const res = await fetch(`${PAY}${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify(body) });
  expect(res.status, `${path}: ${await res.clone().text()}`).toBe(200);
  return res.json();
};

test('a transfer pays its order by itself, from linking the phone to the paid order', async ({ page, context }) => {
  test.setTimeout(180_000);
  const s = await readyStore();

  // The merchant asks for a code, and the card turns to the linked phone by itself.
  await signIn(page, s.phone);
  await expect(page.getByRole('link', { name: ar('الطلبات') }).first()).toBeVisible({ timeout: 20_000 });
  await page.goto('/settings/transfers');
  await expect(page.getByText(ar('يجب تركيب كوكو باي')).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'حفظ', exact: true })).toHaveCount(0);
  await page.goto('/settings/coco-pay');
  await page.getByRole('button', { name: 'تركيب', exact: true }).click();
  await page.getByRole('button', { name: 'ربط هاتف', exact: true }).first().click();
  await expect(page.getByRole('img', { name: ar('كود ربط الهاتف') })).toBeVisible({ timeout: 15_000 });
  const link = (await page.getByRole('link', { name: ar('ربط هذا الهاتف') }).getAttribute('href'))!;
  const code = new URL(link).hash.slice(1);
  expect((await post('/v1/device/pair/check', { code })).store).toContain(s.slug);
  const phone = await post('/v1/device/pair', { code, name: 'هاتف الاختبار' });
  await expect(page.getByText('هاتف الاختبار').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(ar('صلاحية قراءة الرسائل مغلقة')).first()).toBeVisible();
  // A way to transfer, then showing it before the phone is set up: refused with what the phone needs.
  await page.goto('/settings/transfers');
  const card = (title: string) => page.locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
  const saveOf = (title: string) => card(title).getByRole('button', { name: 'حفظ', exact: true });
  await page.getByRole('textbox', { name: ar('طريقة التحويل 1') }).fill('01023160657');
  await saveOf('طرق التحويل').click();
  await expect(page.getByText(ar('تم حفظ إعدادات')).first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole('switch', { name: ar('إظهار الدفع بالتحويل للعملاء') }).click();
  await saveOf('الظهور في المتجر').click();
  await expect(page.getByText(ar('ثم اختر جهات الرسائل')).first()).toBeVisible();
  // The page is open when the phone reports: it follows by itself, and the same save goes on.
  await post('/v1/device/health', { app_version: '0.2.1', sms: true, senders: 1, waiting: 0, unclear: 0 }, phone.key, 'PUT');
  const shown = async () => (await (await s.call('GET', '/admin/integrations')).json()).data.find((a: { id: string }) => a.id === 'coco_pay')?.enabled;
  await expect(async () => {
    const save = saveOf('الظهور في المتجر');
    if (await save.isEnabled()) await save.click({ timeout: 1_000 });
    await expect.poll(shown, { timeout: 2_000 }).toBe(true);
  }).toPass({ timeout: 40_000 });
  await page.goto('/settings/coco-pay');
  await expect(page.getByText('هاتف الاختبار').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(ar('صلاحية قراءة الرسائل مغلقة'))).toHaveCount(0, { timeout: 30_000 });

  // Two orders of 450 wait for a transfer.
  const waiting = async () => {
    const res = await s.call('POST', '/admin/orders', { ...order, paymentPlan: 'wallet', carrier: s.carrierId, transfer: { channel: 'coco_pay' } });
    expect(res.status, await res.clone().text()).toBe(201);
    const o = (await res.json()).data;
    return { id: o.id as string, number: o.orderNumber as string, link: (await (await s.call('GET', `/admin/orders/${o.id}/pay-link`)).json()).data.link as string };
  };
  const read = async (id: string) => (await (await s.call('GET', `/admin/orders/${id}`)).json()).data;
  const first = await waiting();
  const second = await waiting();

  // The customer, and then the message on the phone.
  const pay = await context.newPage();
  await pay.goto(first.link);
  expect(pay.url()).toContain(PAY);
  await expect(pay.locator('#amount')).toContainText('450');
  await expect(pay.locator('#label')).toContainText(first.number);
  await pay.locator('#last4').fill('4821');
  await pay.locator('#send').click();
  const message = { id: `e2e-${Date.now()}-0001`, amount: 45000, last4: ['4821'], sender: 'VF-Cash', received_at: new Date().toISOString() };
  await post('/v1/device/transfers', message, phone.key);
  await expect(pay.locator('#done')).toBeVisible({ timeout: 20_000 });
  await expect.poll(async () => (await read(first.id)).paymentStatus, { timeout: 30_000 }).toBe('paid');
  const paid = await read(first.id);
  expect(paid.deliveryStatus).toBe('confirmed');
  expect(paid.transfer.reference).toBe('4821');

  // The same message again, and the same digits on the other order, pay nothing more.
  await post('/v1/device/transfers', message, phone.key);
  const other = await context.newPage();
  await other.goto(second.link);
  await other.locator('#last4').fill('4821');
  await other.locator('#send').click();
  await expect(other.locator('#checking')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(3_000);
  expect((await read(second.id)).paymentStatus).toBe('awaiting_transfer');
  expect((await read(first.id)).moneySummary.transferred).toBe(450);
  await expect(other.locator('#done')).toBeHidden();

  // The link of a paid order says so, and takes no money.
  await pay.goto(first.link);
  await expect(pay.getByText(ar('تم تأكيد الدفع'))).toBeVisible();

  // Removed from the dashboard, the phone's key stops at once.
  await page.goto('/settings/coco-pay');
  await page.getByRole('button', { name: 'إزالة', exact: true }).first().click();
  await page.getByRole('button', { name: ar('إزالة الهاتف') }).click();
  await expect(page.getByText('هاتف الاختبار')).toHaveCount(0, { timeout: 20_000 });
  const stopped = await fetch(`${PAY}/v1/device/transfers`, { headers: { Authorization: `Bearer ${phone.key}` } });
  expect(stopped.status).toBe(401);
});
