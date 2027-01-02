import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { ar, openCart, order, readyStore, STORE } from './lib';

// Every page on a phone, a tablet and a computer: nothing wider than the screen, and no serious
// accessibility fault (axe: names of buttons and fields, roles, keyboard reach, contrast).
const META = readFileSync(fileURLToPath(new URL('../../apps/admin-dashboard/src/lib/page-metadata.ts', import.meta.url)), 'utf8');
const TABS = readFileSync(fileURLToPath(new URL('../../apps/admin-dashboard/src/components/settings/SettingsPage.tsx', import.meta.url)), 'utf8');
const PAGES = [...META.matchAll(/^ {2}'?([a-z0-9/-]+)'?: \{/gm)]
  .map((m) => m[1])
  .filter((id) => !/\/(edit|details|app)$/.test(id))
  .concat([...TABS.matchAll(/\{ id: '([a-z-]+)', group:/g)].map((m) => `settings/${m[1]}`));
const SIZES = [
  { name: 'phone', width: 375, height: 812 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'phone asking for the desktop site', width: 980, height: 1743 },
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

/** On a phone nothing is drawn as a table (owner, 2026-12-25): every row is a card whose values carry their titles. */
async function tables(page: Page, where: string) {
  const bad = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLTableElement>('table')]
      .filter((t) => t.checkVisibility())
      .flatMap((t) => [...t.tBodies].flatMap((b) => [...b.rows]).flatMap((r) => [r, ...r.cells]))
      .filter((e) => getComputedStyle(e).display.startsWith('table') || (e.matches('td:not([colspan])') && !(e as HTMLElement).dataset.cell))
      .slice(0, 2)
      .map((e) => e.outerHTML.slice(0, 160)),
  );
  return bad.map((x) => `${where}: still a table ${x}`);
}

/** The open page on each screen; the phone and the computer show different menus and layouts, so both are read for faults. */
async function look(page: Page, where: string) {
  const out: string[] = [];
  for (const s of SIZES) {
    await page.setViewportSize({ width: s.width, height: s.height });
    await page.waitForTimeout(400);
    out.push(...(await tooWide(page, `${where} (${s.name})`)));
    if (s.name === 'phone') out.push(...(await tables(page, where)));
    if (s.name === 'phone' || s.name === 'computer') out.push(...(await faults(page, `${where} (${s.name})`)));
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
    await page.goto(`/${id}`);
    await expect(page.locator('h1').first(), id).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(700); // the blocks have faded in: a half-seen text has no true contrast
    found.push(...(await look(page, id)));
  }
  console.log(`SCREENS dashboard ${found.length}\n${found.join('\n')}`);
  expect(found).toEqual([]);
});

test('the dashboard works from a phone', async ({ page }) => {
  test.setTimeout(120_000);
  const s = await readyStore();
  const made = await s.call('POST', '/admin/orders', order);
  expect(made.status, await made.clone().text()).toBe(201);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await page.locator('input[type="tel"]').fill(s.phone);
  await page.locator('input[type="password"]').fill('Strong-pass-123');
  await page.getByRole('button', { name: ar('تسجيل الدخول') }).click();

  // The menu closes by itself once a page is chosen from it, the open page too.
  const menu = page.getByRole('dialog', { name: ar('القائمة الجانبية') });
  const choose = async (name: string) => {
    await page.locator('header [data-sidebar="trigger"]').click({ timeout: 20_000 });
    await menu.getByRole('link', { name: ar(name) }).click();
    await expect(menu).toBeHidden();
  };
  await choose('إدارة الطلبات');
  await expect(page).toHaveURL(/\/orders$/);
  await choose('إدارة الطلبات');

  // The order is a card: its number as the title, its values under their titles, buttons for a finger.
  const card = page.locator('.data-table > tbody > tr').filter({ hasText: 'منى أحمد' }).first();
  await expect(card.locator('td[data-cell="head"]')).toContainText('OR-');
  await expect(card.locator('td[data-label="الإجمالي"]')).toContainText('450');
  const edit = card.getByRole('button', { name: ar('تعديل الطلب') });
  const at = async (l: Locator) => (await l.boundingBox())!;
  const button = await at(edit);
  expect(button.height).toBeGreaterThanOrEqual(36);
  // Small (owner, 2026-12-25): the actions stand at the left, beside the title, not under the values.
  const title = await at(card.locator('td[data-cell="head"]'));
  expect(button.x + button.width).toBeLessThanOrEqual(title.x + 1);
  expect(button.y).toBeLessThan(title.y + title.height);
  expect((await at(card)).height).toBeLessThan(280);
  const found = await tables(page, 'orders');

  // What opens under the card, the filters, the search, the bar and a window all fit.
  await card.locator('td[data-label="المنتجات"] button').click();
  await page.waitForTimeout(500);
  // The card and what opened under it have one colour and touch each other.
  const details = card.locator('xpath=following-sibling::tr[1]');
  const colour = (l: Locator) => l.evaluate((e) => getComputedStyle(e).backgroundColor + getComputedStyle(e).borderRightColor);
  expect(await colour(details)).toBe(await colour(card));
  const box = await at(card);
  expect(Math.abs((await at(details)).y - box.y - box.height)).toBeLessThan(2);
  found.push(...(await tables(page, 'order products')), ...(await tooWide(page, 'order products')));
  const filters = page.getByRole('button', { name: ar('فلاتر الطلبات') });
  await expect(filters).toHaveAttribute('aria-expanded', 'false');
  await filters.click();
  await expect(filters).toHaveAttribute('aria-expanded', 'true');
  await page.waitForTimeout(500);
  found.push(...(await tooWide(page, 'filters')));
  await filters.click();
  await expect(filters).toHaveAttribute('aria-expanded', 'false');
  await page.getByRole('button', { name: ar('فتح البحث') }).click();
  await expect(page.getByRole('searchbox', { name: ar('البحث العام') })).toBeFocused();
  found.push(...(await tooWide(page, 'search')));
  await page.getByRole('button', { name: ar('إغلاق البحث') }).click();
  // Chosen by holding it, with no box on it (owner, 2026-12-26).
  const hold = async (row: Locator) => {
    await row.locator('td[data-cell="head"]').hover();
    await page.mouse.down();
    await page.waitForTimeout(700);
    await page.mouse.up();
    await expect(row.locator('td[data-cell="pick"] input')).toBeChecked();
  };
  await hold(card);
  await expect(page.getByRole('toolbar', { name: ar('إجراءات الجدول') })).toBeVisible();
  await expect(page.getByRole('button', { name: ar('إغلاق الشريط') })).toBeInViewport();
  await page.getByRole('button', { name: ar('إغلاق الشريط') }).click();
  await card.getByRole('button', { name: ar('معاينة الطلب') }).click();
  await expect(page).toHaveURL(/\/orders\/[^/]+$/);
  await page.waitForTimeout(1000);
  found.push(...(await tooWide(page, 'one order')), ...(await tables(page, 'one order')));
  // A product has a picture too.
  await page.goto('/products');
  await hold(page.locator('.data-table > tbody > tr:has(td[data-cell="pick"])').first());
  await page.getByRole('button', { name: ar('إغلاق الشريط') }).click();
  // The phone's back button leaves the page with the menu closed.
  await page.locator('header [data-sidebar="trigger"]').click();
  await expect(menu).toBeVisible();
  await page.goBack();
  await expect(menu).toBeHidden();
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
