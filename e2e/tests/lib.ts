import { execSync } from 'node:child_process';
// Helpers shared by the end-to-end tests.
import { expect, type Page } from '@playwright/test';

const WA_API = process.env.WA_API || 'http://127.0.0.1:8095';

/** Matches Arabic screen text (tolerates a stray tatweel). */
export const ar = (text: string) =>
  new RegExp(
    [...text]
      .map((ch) => ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + 'ـ?')
      .join(''),
  );

/** A fresh value for one run, so tests never collide on unique names. */
export const unique = (prefix: string) => `${prefix}${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

/** A fresh Egyptian mobile for one run. */
export const uniquePhone = () => `015${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

/** The newest 6-digit code sent on WhatsApp to this number (e2e/fake-graph.mjs keeps them), waiting for one other than `old`. */
export async function waCode(phone: string, old = ''): Promise<string> {
  let code = '';
  await expect
    .poll(
      async () => {
        code = (await (await fetch(`${WA_API}/codes/2${phone}`)).json()).code;
        return code !== '' && code !== old;
      },
      { timeout: 20_000, message: `no code sent to ${phone}` },
    )
    .toBe(true);
  return code;
}

/** The 6-digit code in the newest email sent to this address (mailpit keeps them). */
export async function mailCode(email: string): Promise<string> {
  let code = '';
  await expect
    .poll(
      async () => {
        const found = await (await fetch(`${MAIL_API}/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json();
        if (!found.messages?.length) return false;
        const text: string = (await (await fetch(`${MAIL_API}/message/${found.messages[0].ID}`)).json()).Text;
        code = text.match(/\b\d{6}\b/)?.[0] ?? '';
        return code !== '';
      },
      { timeout: 20_000, message: `no code sent to ${email}` },
    )
    .toBe(true);
  return code;
}

/** Signs up a new store through the real screens and returns its owner's details. */
export async function signUp(page: Page) {
  resetSignupLimit();
  const slug = unique('e2e-');
  const owner = { store: `متجر ${slug}`, slug, name: 'تاجر الاختبار', phone: uniquePhone(), email: `${slug}@e2e.test`, password: 'Strong-pass-123' };
  await page.goto('/?signup=1');
  await page.locator('input[autocomplete="organization"]').fill(owner.store);
  await page.locator('input[autocapitalize="none"]').fill(owner.slug);
  // Sign-up is one step at a time (owner, 2026-12-13): store, you, sign-in, code.
  await page.getByRole('button', { name: ar('التالي') }).click();
  await page.locator('input[autocomplete="name"]').fill(owner.name);
  await page.locator('input[autocomplete="tel"]').fill(owner.phone);
  await page.getByRole('button', { name: ar('التالي') }).click();
  await page.locator('input[type="email"]').fill(owner.email);
  await page.locator('input[autocomplete="new-password"]').fill(owner.password);
  await page.getByRole('button', { name: ar('إرسال كود التأكيد') }).click();
  await page.locator('input[autocomplete="one-time-code"]').fill(await waCode(owner.phone));
  await page.getByRole('button', { name: ar('تأكيد وإنشاء المتجر') }).click();
  return owner;
}

/** Clears the sign-up limit (10 a device an hour) on the test machine's Redis only, so a run can
 *  open more stores than that. The platform keeps its limit; only this run's counter is cleared. */
export function resetSignupLimit() {
  const c = process.env.E2E_REDIS_CONTAINER;
  if (c) execSync(`docker exec ${c} sh -c "redis-cli --scan --pattern '*signup*' | xargs -r redis-cli del"`, { stdio: 'ignore' });
}

export const PAY = process.env.COCO_PAY_URL || 'http://127.0.0.1:8100';
const MAIL_API = process.env.MAIL_API || 'http://127.0.0.1:8025/api/v1';
const API = process.env.API_URL || 'http://127.0.0.1:8080/api/v1';

/** A signed-up store through the API alone (no screens), with a call helper using its token. */
export async function apiStore() {
  resetSignupLimit();
  const slug = unique('api-');
  const email = `${slug}@e2e.test`;
  const phone = uniquePhone();
  const start = await fetch(`${API}/auth/signup/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ storeName: `متجر ${slug}`, storeSlug: slug, name: 'تاجر', phone, email, password: 'Strong-pass-123' }),
  });
  expect(start.status, await start.clone().text()).toBeLessThan(300);
  const verify = await fetch(`${API}/auth/signup/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone, code: await waCode(phone) }),
  });
  expect(verify.status).toBeLessThan(300);
  const { token } = await verify.json();
  const call = (method: string, path: string, body?: unknown) =>
    fetch(`${API}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  return { slug, email, phone, token, call };
}

/** One call to the CoCo Pay server, as its app makes it. */
export const payCall = async (path: string, body: unknown, key = '', method = 'POST') => {
  const res = await fetch(`${PAY}${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify(body) });
  expect(res.status, `${path}: ${await res.clone().text()}`).toBe(200);
  return res.json();
};
/** What a phone that finished its setup reports. */
export const READY_PHONE = { app_version: '0.2.1', sms: true, senders: 1, waiting: 0, unclear: 0 };

/** A store ready to take orders, as a merchant sets it up: one shipping company that serves Cairo
 *  (50 EGP to Dokki) and the product the order names. */
export async function readyStore(costPrice?: number) {
  const s = await apiStore();
  const company = await s.call('POST', '/admin/integrations/shipping', { name: 'شركة الاختبار' });
  expect(company.status, await company.clone().text()).toBe(201);
  const carrier = (await company.json()).data;
  const settings = await s.call('PUT', `/admin/integrations/${carrier.id}/settings`, {
    enabled: true,
    settings: { companyName: 'شركة الاختبار', rates: { القاهرة: { ships: true, areas: [{ name: 'الدقي', price: 50 }] } } },
  });
  expect(settings.status, await settings.clone().text()).toBe(200);
  const product = await s.call('POST', '/admin/products', {
    name: 'حقيبة', code: 'BAG-1', category: '', status: 'published',
    variants: [{ name: 'افتراضي', sku: 'BAG-1', price: 200, stock: 50, ...(costPrice === undefined ? {} : { costPrice }) }],
  });
  expect(product.status, await product.clone().text()).toBe(201);
  return { ...s, carrierId: carrier.id as string };
}

export const order = {
  customerName: 'منى أحمد',
  customerPhone: '01012345678',
  customerGovernorate: 'القاهرة',
  customerAddress: 'شارع التحرير، الدقي',
  customerArea: 'الدقي',
  paymentPlan: 'cod',
  shippingManual: true,
  shippingFee: 50,
  items: [{ name: 'حقيبة', quantity: 2, unitPrice: 200 }],
};

export const STORE = process.env.STORE_URL || 'http://127.0.0.1:4174';

/** Sends the store's calls to the test API. */
export const toTestApi = (page: Page) =>
  page.route('**/api/v1/**', async (route) => {
    if (new URL(route.request().url()).pathname.endsWith('/live')) return route.abort(); // never ends, so it would outlive the test
    const headers = { ...route.request().headers() };
    delete headers.origin; // the test machine's address is not one of the store's
    await route.fulfill({ response: await route.fetch({ url: route.request().url().replace(/^.*\/api\/v1/, API), headers }) });
  });

/** One value straight from the test machine's database. */
export const dbValue = (sql: string) => execSync('docker exec -i pg psql -U postgres -d coco_e2e -tA', { input: sql }).toString().trim();

/** Signs in through the real screen. */
export async function signIn(page: Page, phone: string, password = 'Strong-pass-123') {
  await page.goto('/');
  await page.locator('input[type="tel"]').fill(phone);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
}

/** Opens the store with one product in the cart; the store's calls go to the test API. */
export async function openCart(page: Page) {
  const s = await readyStore();
  // The store lists a governorate only when it has a price of its own.
  const rates = { القاهرة: { ships: true, price: 60, areas: [{ name: 'الدقي', price: 50 }] } };
  const priced = await s.call('PUT', `/admin/integrations/${s.carrierId}/settings`, { enabled: true, settings: { companyName: 'شركة الاختبار', rates } });
  expect(priced.status, await priced.clone().text()).toBe(200);
  const cod = await s.call('POST', '/admin/integrations/cod/install', { kind: 'payment', name: 'الدفع عند الاستلام', settings: {} });
  expect(cod.status, await cod.clone().text()).toBeLessThan(300);
  await toTestApi(page);
  const { publicKey } = await (await fetch(`${API}/stores/${s.slug}`)).json();
  const call = (path: string, body?: unknown) =>
    fetch(`${API}/storefront${path}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'X-Store-Key': publicKey }, body: body && JSON.stringify(body) });
  const product = (await (await call('/products')).json()).data[0];
  const cart = await call('/carts', { items: [{ productId: product.id, variantId: product.variants[0].id, quantity: 1 }] });
  expect(cart.status, await cart.clone().text()).toBe(201);
  const { id } = await cart.json();
  await page.addInitScript(([key, value]) => localStorage.getItem(key) ?? localStorage.setItem(key, value), [`coco_cart_id:${s.slug}`, id]);
  await page.goto(`${STORE}/${s.slug}/cart`);
  return { ...s, cartId: id as string };
}
