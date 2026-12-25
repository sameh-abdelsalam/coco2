import { execSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { ar, readyStore, uniquePhone } from './lib';

const STORE = process.env.STORE_URL || 'http://127.0.0.1:4174';
const API = process.env.API_URL || 'http://127.0.0.1:8080/api/v1';
const redis = (cmd: string) => execSync(`docker exec ${process.env.E2E_REDIS_CONTAINER || 'redis'} redis-cli ${cmd}`).toString().trim();

/** Opens the store with one product in the cart; the store's calls go to the test API. */
async function openCart(page: Page) {
  const s = await readyStore();
  // The store lists a governorate only when it has a price of its own.
  const rates = { القاهرة: { ships: true, price: 60, areas: [{ name: 'الدقي', price: 50 }] } };
  const priced = await s.call('PUT', `/admin/integrations/${s.carrierId}/settings`, { enabled: true, settings: { companyName: 'شركة الاختبار', rates } });
  expect(priced.status, await priced.clone().text()).toBe(200);
  const cod = await s.call('POST', '/admin/integrations/cod/install', { kind: 'payment', name: 'الدفع عند الاستلام', settings: {} });
  expect(cod.status, await cod.clone().text()).toBeLessThan(300);
  await page.route('**/api/v1/**', async (route) => {
    if (new URL(route.request().url()).pathname.endsWith('/live')) return route.abort(); // never ends, so it would outlive the test
    const headers = { ...route.request().headers() };
    delete headers.origin; // the test machine's address is not one of the store's
    await route.fulfill({ response: await route.fetch({ url: route.request().url().replace(/^.*\/api\/v1/, API), headers }) });
  });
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

async function orderAs(page: Page, name: string, address: string) {
  await page.getByRole('button', { name: ar('متابعة إلى بيانات التوصيل') }).click();
  await page.locator('#checkout-name').fill(name);
  await page.locator('#checkout-phone').fill(uniquePhone());
  await page.locator('#checkout-governorate').fill('القاهرة');
  await page.getByRole('option', { name: ar('القاهرة') }).click();
  await page.locator('#checkout-area').fill('الدقي');
  await page.getByRole('option', { name: ar('الدقي') }).click();
  await page.locator('#checkout-address').fill(address);
  await page.getByRole('button', { name: ar('متابعة إلى طريقة الدفع') }).click();
  await page.getByRole('button', { name: 'تأكيد الطلب', exact: true }).click();
}

const orders = async (s: { call: (m: string, p: string) => Promise<Response> }, query = '') => (await (await s.call('GET', `/admin/orders?page=1&limit=30${query}`)).json()).total as number;

/** Slides the piece to a place, with the mouse like a buyer. */
async function slideTo(page: Page, x: number) {
  const track = (await page.locator('.coco-check__track').boundingBox())!;
  const at = (v: number) => track.x + 24 + ((track.width - 48) * v) / 256;
  const y = track.y + track.height / 2;
  const now = Number(await page.locator('.coco-check input').inputValue());
  await page.mouse.move(at(now), y);
  await page.mouse.down();
  await page.mouse.move(at(x), y, { steps: 8 });
  await page.mouse.up();
}

const gap = () => Number(redis(`hget ${redis("--scan --pattern 'captcha:*'").split('\n').find((k) => /^captcha:[0-9a-f]{32}$/.test(k))} gap`));

test('a normal buyer orders without meeting the picture check', async ({ page }) => {
  const s = await openCart(page);
  await orderAs(page, 'منى أحمد', 'شارع التحرير، عمارة 15');
  await expect(page.getByText(/OR-\d+/).first()).toBeVisible({ timeout: 20_000 });
  expect(await orders(s, '&review=waiting')).toBe(0);
});

test('the browser back button moves between the steps, and the typed details stay', async ({ page }) => {
  await openCart(page);
  await page.getByRole('button', { name: ar('متابعة إلى بيانات التوصيل') }).click();
  await page.getByRole('button', { name: ar('متابعة إلى طريقة الدفع') }).click();
  await expect(page.locator('#checkout-name')).toBeFocused(); // the first missing field
  await page.locator('#checkout-address').fill('شارع التحرير، عمارة 15');
  await page.evaluate(() => (window.location.hash = '#order')); // a jump inside the page keeps the step
  await expect(page.locator('#checkout-address')).toBeVisible();
  await page.goBack();
  await page.goBack();
  await expect(page.getByRole('heading', { name: ar('منتجات السلة') })).toBeVisible();
  await page.goForward();
  await page.reload();
  await expect(page.locator('#checkout-address')).toHaveValue('شارع التحرير، عمارة 15');
});

test('a doubted buyer solves the picture and the order goes on', async ({ page }) => {
  const s = await openCart(page);
  await orderAs(page, 'asdfgh qwerty', 'zxcvbnm asdfgh');
  await expect(page.getByRole('dialog', { name: ar('خطوة تحقق سريعة') })).toBeVisible();
  await expect(page.locator('.coco-check__picture img').first()).toBeVisible();
  expect(await orders(s)).toBe(0);
  const right = gap();
  await slideTo(page, right > 150 ? 60 : 240);
  await expect(page.getByText(ar('حاول مرة أخرى'))).toBeVisible();
  await slideTo(page, right);
  await expect(page.getByText(/OR-\d+/).first()).toBeVisible({ timeout: 20_000 });
  expect(await orders(s, '&review=waiting')).toBe(0);
});

test('closing the picture keeps the order, held for the merchant', async ({ page }) => {
  const s = await openCart(page);
  await orderAs(page, 'asdfgh qwerty', 'zxcvbnm asdfgh');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText(/OR-\d+/).first()).toBeVisible({ timeout: 20_000 });
  expect(await orders(s, '&review=waiting')).toBe(1);
});
