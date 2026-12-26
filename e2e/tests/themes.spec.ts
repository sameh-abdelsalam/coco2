// The merchant's AI tool builds a whole theme: save, preview, publish, shop in it, go back.
import { expect, test } from '@playwright/test';
import { openCart, STORE } from './lib';

const API = process.env.API_URL || 'http://127.0.0.1:8080/api/v1';

test('an AI tool designs the store, the customer shops in it, and the merchant goes back', async ({ page }) => {
  const s = await openCart(page);
  for (let i = 0; i < 25; i++) {
    const code = `T-${i}`;
    const made = await s.call('POST', '/admin/products', { name: `منتج ${i}`, code, category: '', status: 'published', variants: [{ name: 'افتراضي', sku: code, price: 100 + i, stock: 5 }] });
    expect(made.status, await made.clone().text()).toBe(201);
  }
  const link = await s.call('POST', '/admin/ai-tools', { name: 'أداة الاختبار', canPublish: true });
  expect(link.status, await link.clone().text()).toBeLessThan(300);
  const { token } = (await link.json()).data;
  const tool = async (name: string, args: unknown = {}) => {
    const res = await fetch(`${API}/ai/tools/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(args) });
    const body = await res.json();
    expect(res.status, `${name}: ${JSON.stringify(body).slice(0, 500)}`).toBe(200);
    return body.result;
  };
  const home = `${STORE}/${s.slug}/`;
  const theme = page.locator('.coco-theme');
  // The server keeps catalog answers for 10 seconds, so a change is looked for again until it shows.
  const settled = (url: string, check: () => Promise<void>) =>
    expect(async () => {
      await page.goto(url);
      await check();
    }).toPass({ timeout: 40_000 });

  // The starter theme is clean; a dead link in it is named after the save.
  const { sections, style } = await tool('get_starter_theme');
  const saved = await tool('save_design', { sections, style });
  expect(saved.problems).toBeUndefined();
  expect(saved.advice).toBeUndefined();
  const wrong = await tool('edit_design', { edits: [{ in: 'footer', old: '{{ links.track_order }}', new: '/no-such-page' }] });
  expect(JSON.stringify(wrong.advice)).toContain('/no-such-page');
  const fixed = await tool('edit_design', { edits: [{ in: 'footer', old: '/no-such-page', new: '{{ links.track_order }}' }] });
  expect(fixed.advice).toBeUndefined();

  // Customers still see the platform's design; the preview link shows the draft.
  await page.goto(home);
  await expect(page.locator('[data-coco-part="header"]')).toBeVisible();
  await expect(theme).toHaveCount(0);
  await page.goto(home + new URL(fixed.previewUrl).search);
  await expect(theme.locator('header.header')).toBeVisible();
  await expect(page.locator('[data-coco-part="preview-banner"]')).toBeVisible();

  await tool('publish_design');
  await page.evaluate(() => sessionStorage.clear());
  await settled(home, async () => {
    await expect(theme.locator('header.header')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('[data-coco-part="preview-banner"]')).toHaveCount(0);
  });

  // 26 products: two pages, the order by price, and the cart's count follows an add.
  await settled(home + 'products', () => expect(theme.locator('.card')).toHaveCount(24, { timeout: 5000 }));
  await expect(theme.locator('.pager a')).toHaveAttribute('href', /\/products\?page=2$/);
  await settled(home + 'products?page=2', () => expect(theme.locator('.card')).toHaveCount(2, { timeout: 5000 }));
  await page.goto(home + 'products?sort=price_asc');
  await expect(theme.locator('.card__name').first()).toHaveText('منتج 0');
  await expect(theme.locator('[data-coco-cart-count]')).toHaveText('1');
  await theme.locator('[data-coco-add-to-cart]').first().click();
  await expect(theme.locator('[data-coco-cart-count]')).toHaveText('2');
  await page.goto(home + 'cart');
  await expect(theme.locator('[data-coco-cart]')).toContainText('حقيبة');

  await tool('rollback_design');
  await settled(home, () => expect(page.locator('[data-coco-part="header"]')).toBeVisible({ timeout: 5000 }));
  await expect(theme).toHaveCount(0);
});
