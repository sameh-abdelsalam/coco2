import { execSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { ar, openCart, uniquePhone } from './lib';

const redis = (cmd: string) => execSync(`docker exec ${process.env.E2E_REDIS_CONTAINER || 'redis'} redis-cli ${cmd}`).toString().trim();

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

test('buy now never piles up, and keeps the quantity already in the cart', async ({ page }) => {
  await openCart(page);
  const row = page.locator('li', { has: page.locator('span[aria-live="polite"]') });
  const buyNow = async () => {
    await row.locator('button:not([aria-hidden])').first().click(); // the product's name opens its page
    await page.locator('[data-coco-part="form-buy"]').click();
    await page.getByRole('button', { name: ar('الرجوع إلى المنتجات') }).click(); // it opens the delivery step
  };
  const quantity = row.locator('span[aria-live="polite"]');
  await buyNow();
  await expect(quantity).toHaveText('1');
  await row.locator('button[aria-label^="زيادة كمية"]').click();
  await expect(quantity).toHaveText('2');
  await buyNow();
  await expect(quantity).toHaveText('2');
  // Two more chosen on the product page and added, then buy now there: 4 stay 4, not 2.
  await row.locator('button:not([aria-hidden])').first().click();
  await page.locator('button[aria-label="زيادة الكمية"]').click();
  await page.locator('[data-coco-part="form-add"]').click();
  await expect(page.getByText(ar('تمت الإضافة للسلة بنجاح'))).toBeVisible();
  await page.locator('[data-coco-part="form-buy"]').click();
  await page.getByRole('button', { name: ar('الرجوع إلى المنتجات') }).click();
  await expect(quantity).toHaveText('4');
});
