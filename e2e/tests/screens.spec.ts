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

/** Text, fields and buttons that stick out of the screen. The pages clip their sides, so the page's
 *  own width never tells; what scrolls sideways on purpose, moves, or is only drawn is left out. */
async function tooWide(page: Page, where: string) {
  const wide = await page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const meant = (e: Element) => {
      for (let a: Element | null = e; a && a !== document.body; a = a.parentElement) {
        const css = getComputedStyle(a);
        if (a.getAttribute('aria-hidden') === 'true' || a.hasAttribute('inert') || a.classList.contains('sr-only')) return true;
        if (css.pointerEvents === 'none' || css.textOverflow === 'ellipsis' || css.webkitLineClamp !== 'none') return true;
        if (a !== e && /auto|scroll/.test(css.overflowX) && a.scrollWidth > a.clientWidth) return true;
        if (a.getAnimations().length) return true;
      }
      return false;
    };
    const says = (e: Element) => e.matches('a, button, input, select, textarea, img') || [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
    return [...document.body.querySelectorAll('*')]
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 1 && r.height > 1 && (r.left < -1 || r.right > w + 1) && says(e) && e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !meant(e);
      })
      .slice(0, 3)
      .map((e) => `${Math.round(e.getBoundingClientRect().left)}..${Math.round(e.getBoundingClientRect().right)} of ${w}: ${e.outerHTML.slice(0, 200)}`);
  });
  return wide.map((x) => `${where}: sticks out ${x}`);
}

async function faults(page: Page, where: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  return violations
    .filter((v) => v.impact === 'critical' || v.impact === 'serious')
    .map((v) => `${where}: ${v.id} x${v.nodes.length}: ${v.nodes.slice(0, 2).map((n) => `${n.html.slice(0, 170)} ${n.any[0]?.message ?? ''}`).join(' || ')}`);
}

/** The open page on each screen; the phone and the computer show different menus and layouts, so both are read for faults. */
async function look(page: Page, where: string) {
  const out: string[] = [];
  for (const s of SIZES) {
    await page.setViewportSize({ width: s.width, height: s.height });
    await page.waitForTimeout(400);
    out.push(...(await tooWide(page, `${where} (${s.name})`)));
    if (s.name !== 'tablet') out.push(...(await faults(page, `${where} (${s.name})`)));
  }
  return out;
}

test('the width check sees what a page cuts off', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.setContent('<body style="margin:0;overflow-x:clip"><div style="overflow-x:clip"><p style="width:600px">wide</p></div><p>fits</p></body>');
  expect(await tooWide(page, 'x')).toHaveLength(1);
});

test('every dashboard page fits every screen and can be used by everyone', async ({ page }) => {
  test.setTimeout(PAGES.length * 20_000 + 60_000);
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
    found.push(...(await look(page, id)));
  }
  console.log(`SCREENS dashboard ${found.length}\n${found.join('\n')}`);
  expect(found).toEqual([]);
});

test('every store page fits every screen and can be used by everyone', async ({ page }) => {
  test.setTimeout(240_000);
  const found: string[] = [];
  const s = await openCart(page);
  const product = page.locator('a[href*="/product"]').first();
  // Enough products for the strip under a product to loop, one with a long name.
  for (let i = 1; i <= 5; i++) {
    const name = i === 1 ? 'حقيبة جلد طبيعي كبيرة للسفر والعمل بجيوب داخلية متعددة' : `حقيبة ${i}`;
    const res = await s.call('POST', '/admin/products', { name, code: `BAG-X${i}`, category: '', status: 'published', variants: [{ name: 'افتراضي', sku: `BAG-X${i}`, price: 100 + i, stock: 5 }] });
    expect(res.status, await res.clone().text()).toBe(201);
  }
  const see = async (where: string) => {
    await page.waitForTimeout(1500);
    found.push(...(await look(page, where)));
  };
  for (const path of ['', '/products', '/cart', '/track', '/search?q=x', '/no-such-page']) {
    await page.goto(`${STORE}/${s.slug}${path}`);
    await see(`store ${path || 'home'}`);
  }
  await page.goto(`${STORE}/${s.slug}/search`);
  await expect(product, 'a product card is a link').toBeVisible({ timeout: 15_000 });
  await see('store all products');
  await product.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/product\//);
  await see('store product');
  await page.goto(`${STORE}/${s.slug}/cart`);
  await page.getByRole('button', { name: ar('متابعة إلى بيانات التوصيل') }).click();
  await see('store delivery details');
  console.log(`SCREENS store ${found.length}\n${found.join('\n')}`);
  expect(found).toEqual([]);
});
