import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { ar, openCart, order, readyStore, STORE } from './lib';

// Every page on a phone, a tablet and a computer: nothing wider than the screen, and no serious
// accessibility fault (axe: names of buttons and fields, roles, keyboard reach, contrast).
const META = readFileSync(fileURLToPath(new URL('../../apps/admin-dashboard/src/lib/page-metadata.ts', import.meta.url)), 'utf8');
const PAGES = [...META.matchAll(/^ {2}'?([a-z0-9/-]+)'?: \{/gm)].map((m) => m[1]).filter((id) => !/\/(edit|details|app)$/.test(id));
const SIZES = [
  { name: 'phone', width: 375, height: 812 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'computer', width: 1440, height: 900 },
];

/** What sticks out of the screen: the page itself, or the widest thing that makes it so. */
async function tooWide(page: Page, where: string) {
  const out: string[] = [];
  for (const s of SIZES) {
    await page.setViewportSize({ width: s.width, height: s.height });
    await page.waitForTimeout(250);
    const wide = await page.evaluate(() => {
      const el = document.documentElement;
      if (el.scrollWidth <= el.clientWidth + 1) return '';
      const w = el.clientWidth;
      const off = [...document.body.querySelectorAll('*')].find((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && (r.left < -1 || r.right > w + 1);
      });
      return `${el.scrollWidth} in ${w}: ${off?.outerHTML.slice(0, 160)}`;
    });
    if (wide) out.push(`${where} (${s.name}): ${wide}`);
  }
  return out;
}

async function faults(page: Page, where: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  return violations
    .filter((v) => v.impact === 'critical' || v.impact === 'serious')
    .map((v) => `${where}: ${v.id} x${v.nodes.length}: ${v.nodes.slice(0, 2).map((n) => `${n.html.slice(0, 170)} ${n.any[0]?.message ?? ''}`).join(' || ')}`);
}

test('every dashboard page fits every screen and can be used by everyone', async ({ page }) => {
  test.setTimeout(PAGES.length * 15_000 + 60_000);
  const found: string[] = [];
  const s = await readyStore(); // with a product and an order, so the tables have rows
  const made = await s.call('POST', '/admin/orders', order);
  expect(made.status, await made.clone().text()).toBe(201);
  await page.goto('/');
  await page.locator('input[type="tel"]').fill(s.phone);
  await page.locator('input[type="password"]').fill('Strong-pass-123');
  await page.getByRole('button', { name: ar('تسجيل الدخول') }).click();
  await expect(page.getByRole('link', { name: ar('الطلبات') }).first()).toBeVisible({ timeout: 20_000 });
  for (const id of PAGES) {
    await page.goto(id === 'home' ? '/' : `/${id}`);
    await expect(page.locator('h1').first(), id).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(700); // the blocks have faded in: a half-seen text has no true contrast
    found.push(...(await tooWide(page, id)), ...(await faults(page, id)));
  }
  console.log(`SCREENS dashboard ${found.length}\n${found.join('\n')}`);
  expect(found).toEqual([]);
});

test('every store page fits every screen and can be used by everyone', async ({ page }) => {
  test.setTimeout(180_000);
  const found: string[] = [];
  const s = await openCart(page);
  const product = page.locator('a[href*="/product"]').first();
  const look = async (where: string) => {
    await page.waitForTimeout(1500);
    found.push(...(await tooWide(page, where)), ...(await faults(page, where)));
  };
  for (const path of ['', '/products', '/cart', '/track', '/search?q=x', '/no-such-page']) {
    await page.goto(`${STORE}/${s.slug}${path}`);
    await look(`store ${path || 'home'}`);
  }
  await page.goto(`${STORE}/${s.slug}/search`);
  await expect(product, 'a product card is a link').toBeVisible({ timeout: 15_000 });
  await look('store all products');
  await product.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/product\//);
  await look('store product');
  await page.goto(`${STORE}/${s.slug}/cart`);
  await page.getByRole('button', { name: ar('متابعة إلى بيانات التوصيل') }).click();
  await look('store delivery details');
  console.log(`SCREENS store ${found.length}\n${found.join('\n')}`);
  expect(found).toEqual([]);
});
