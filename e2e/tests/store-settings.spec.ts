import { expect, test } from '@playwright/test';
import { ar, payCall, READY_PHONE, readyStore, STORE, toTestApi, uniquePhone } from './lib';

const API = process.env.API_URL || 'http://127.0.0.1:8080/api/v1';

// Every setting the store obeys, turned on and then off again, read back from the store's own side
// (owner, 2027-01-02: «هل كله شغال مع الإعدادات اللي بتتفعل ولا لأ؟»).
test('every setting changes the store when it is on, and stops when it is off', async ({ page }) => {
  test.setTimeout(240_000);
  const s = await readyStore();
  const { publicKey } = await (await fetch(`${API}/stores/${s.slug}`)).json();
  const shop = (method: string, path: string, body?: unknown) =>
    fetch(`${API}/storefront${path}`, { method, headers: { 'Content-Type': 'application/json', 'X-Store-Key': publicKey }, body: body && JSON.stringify(body) });
  const config = async () => (await shop('GET', '/config')).json();
  /** What the store's own API says, once the saved setting has reached it. */
  const shows = (what: string, read: () => Promise<unknown>, want: unknown) => expect.poll(read, { message: what, timeout: 15_000 }).toEqual(want);
  const ok = async (res: Response) => {
    expect(res.status, await res.clone().text()).toBeLessThan(300);
    return res.json();
  };
  const app = (id: string, settings: unknown, enabled = true) => s.call('PUT', `/admin/integrations/${id}/settings`, { enabled, settings }).then(ok);
  const store = { active: true, name: 'متجر التجربة', bio: '', shippingPolicy: '', returnPolicy: '', phone: '', whatsapp: '', email: '', address: '', social: {} };
  const saveStore = (patch: Partial<typeof store>) => s.call('PUT', '/admin/settings', { store: { ...store, ...patch } }).then(ok);

  await ok(await s.call('POST', '/admin/integrations/cod/install', { kind: 'payment', name: 'الدفع عند الاستلام', settings: {} }));
  const product = (await (await shop('GET', '/products')).json()).data[0];
  const { id: cartId } = await ok(
    await shop('POST', '/carts', { items: [{ productId: product.id, variantId: product.variants[0].id, quantity: 1 }], governorate: 'القاهرة', area: 'الدقي', payment: 'cod' }),
  );
  const cart = async () => (await shop('GET', `/carts/${cartId}`)).json();
  const totals = async (...keys: string[]) => {
    const t = (await cart()).totals;
    return keys.map((k) => t[k]);
  };

  await test.step('shipping: price, free from an amount, a governorate off', async () => {
    const company = (rate: object, policies?: object) =>
      app(s.carrierId, { companyName: 'شركة الاختبار', rates: { القاهرة: { ships: true, price: 60, areas: [{ name: 'الدقي', price: 50 }], ...rate } }, policies });
    await company({});
    await shows('the area price', () => totals('shipping', 'total'), [50, 250]);
    await company({}, { freeShippingFrom: 200, refusal: { rule: 'store' }, returns: { rule: 'store' }, exchange: { rule: 'store' } });
    await shows('free shipping from 200', () => totals('shipping', 'freeShipping', 'total'), [0, true, 200]);
    await shows('the store tells it', async () => (await config()).shipping.freeShippingFrom, 200);
    await company({ ships: false });
    await shows('no governorate is offered', async () => (await config()).shipping.governorates, []);
    await shows('the cart says why', async () => !!(await cart()).problems.governorate, true);
    await company({});
    await shows('back on', async () => [(await config()).shipping.governorates.length, ...(await totals('shipping', 'total'))], [1, 50, 250]);
  });

  await test.step('cash on delivery: fee and the largest order', async () => {
    await app('cod', { extraFee: 15 });
    await shows('the fee', () => totals('codFee', 'total'), [15, 265]);
    await app('cod', { maxOrderValue: 100 });
    await shows('over the largest order', async () => !!(await cart()).problems.payment, true);
    await app('cod', {});
    await shows('both off', async () => [(await cart()).problems.payment, ...(await totals('codFee', 'total'))], [undefined, 0, 250]);
  });

  await test.step('transfer: shown, its numbers, each way to pay ahead with its reward', async () => {
    const install = (enabled: boolean) => s.call('POST', '/admin/integrations/coco_pay/install', { kind: 'payment', name: 'CoCo Pay', enabled, settings: {} });
    expect((await install(true)).status, 'shown with no phone: refused').toBe(422);
    await ok(await install(false));
    expect((await s.call('PUT', '/admin/integrations/coco_pay/settings', { enabled: true })).status, 'the switch with no phone: refused').toBe(422);
    const { link } = await ok(await s.call('POST', '/admin/pay-devices/link'));
    const phone = await payCall('/v1/device/pair', { code: new URL(link).hash.slice(1), name: 'هاتف الاختبار' });
    await payCall('/v1/device/health', READY_PHONE, phone.key, 'PUT');
    const off = { on: false };
    const prepay = { full: off, shipping: off, deposit: off, depositRule: 'percent', depositPercent: 20, timeoutMinutes: 30, reminderAuto: false, reminderMinutes: 5 };
    const pay = (rules: object, more: object = {}, enabled = true) =>
      app('coco_pay', { accounts: ['01023160657', '01099999999'], prepay: { ...prepay, ...rules }, ...more }, enabled);
    const transfer = async () => (await config()).payments.find((p: { id: string }) => p.id === 'coco_pay');
    await pay({ full: { on: true } }, {}, false);
    await shows('off: not offered', async () => (await config()).payments.map((p: { id: string }) => p.id), ['cod']);
    await pay({ full: { on: true } }, { shownName: 'محفظة أو إنستاباي' });
    await shows('on: its name and numbers', async () => [(await transfer())?.name, (await transfer())?.accounts], ['محفظة أو إنستاباي', ['01023160657', '01099999999']]);
    await pay({ full: { on: true } }, { hiddenAccounts: ['01099999999'] });
    await shows('a hidden number', async () => (await transfer())?.accounts, ['01023160657']);

    await ok(await shop('PATCH', `/carts/${cartId}`, { payment: 'coco_pay', plan: 'wallet' }));
    const options = async () => ((await cart()).payOptions ?? []).map((o: { id: string; payNow: number; payOnDelivery: number }) => [o.id, o.payNow, o.payOnDelivery]);
    await shows('the whole order only', options, [['wallet', 250, 0]]);
    await pay({ full: { on: true, discountPercent: 10, freeShipping: true } });
    await shows('a discount and free shipping for the whole order', options, [['wallet', 180, 0]]);
    await pay({ full: { on: true }, shipping: { on: true, discountAmount: 20 }, deposit: { on: true } });
    await shows('all three', options, [
      ['wallet', 250, 0],
      ['shipping', 50, 180],
      ['deposit', 50, 200],
    ]);
    await pay({ full: { on: true }, shipping: { on: true }, deposit: { on: true }, partMinOrder: 500 });
    await shows('a part only from 500', options, [['wallet', 250, 0]]);
    await pay({ full: { on: true } }, {}, false);
    await shows('off again', async () => (await config()).payments.length, 1);
    await ok(await shop('PATCH', `/carts/${cartId}`, { payment: 'cod', plan: 'cod' }));
  });

  await test.step('ads: the pixel loads only while it is on', async () => {
    const tracking = (enabled: boolean, more = {}) =>
      s.call('PUT', '/admin/settings', { tracking: { tiktok: { enabled, id: 'C4TESTPIXEL' }, purchaseAt: 'ordered', ...more } }).then(ok);
    const read = async () => (await config()).tracking;
    await tracking(true);
    await shows('on', async () => (await read()).pixels, [{ platform: 'tiktok', id: 'C4TESTPIXEL' }]);
    await tracking(true, { purchaseAt: 'delivered', events: { pageView: true, viewContent: false, addToCart: true, initiateCheckout: true, addPaymentInfo: true } });
    await shows('when the purchase counts, and an event off', async () => [(await read()).purchaseAt, (await read()).events.viewContent, (await read()).events.addToCart], [
      'delivered',
      false,
      true,
    ]);
    await tracking(false);
    await shows('off', async () => (await read()).pixels, []);
  });

  await toTestApi(page);
  await test.step('the store page: name, about, policies', async () => {
    await saveStore({ bio: 'شنط جلد طبيعي صناعة يدوية', shippingPolicy: 'التوصيل خلال ثلاثة أيام', returnPolicy: 'الاسترجاع خلال أسبوعين' });
    await shows('saved', async () => (await config()).store.returnPolicy, 'الاسترجاع خلال أسبوعين');
    await page.goto(`${STORE}/${s.slug}/`);
    await expect(page.getByText(ar('شنط جلد طبيعي صناعة يدوية')).first()).toBeVisible({ timeout: 20_000 });
    await expect(page).toHaveTitle(/متجر التجربة/);
    await page.goto(`${STORE}/${s.slug}/product/${product.id}`);
    await expect(page.getByText(ar('سياسة الشحن')).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(ar('سياسة الاستبدال والاسترجاع')).first()).toBeVisible();
    await saveStore({});
    await shows('cleared', async () => (await config()).store.returnPolicy, undefined);
    await page.reload();
    await expect(page.getByRole('heading', { name: ar('حقيبة') }).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(ar('سياسة الاستبدال والاسترجاع'))).toHaveCount(0);
  });

  await test.step('closed: no visits and no orders; open again: the order goes through', async () => {
    const buy = () => shop('POST', `/carts/${cartId}/checkout`, { customerName: 'منى أحمد', customerPhone: uniquePhone(), address: 'شارع التحرير، عمارة 15' });
    await saveStore({ active: false });
    await shows('closed', async () => (await config()).store.active, false);
    await page.goto(`${STORE}/${s.slug}/`);
    await expect(page.getByText(ar('غير متاح حاليًا')).first()).toBeVisible({ timeout: 20_000 });
    const refused = await buy();
    expect([refused.status, (await refused.json()).code]).toEqual([409, 'store_closed']);
    await saveStore({});
    await shows('open', async () => (await config()).store.active, true);
    const order = await ok(await buy());
    expect([order.total, order.payNow, order.payOnDelivery, order.next]).toEqual([250, 0, 250, 'confirmation']);
  });
});
