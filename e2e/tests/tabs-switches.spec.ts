import { expect, test } from '@playwright/test';
import { ar, signUp } from './lib';

const ready = async (page: import('@playwright/test').Page) => {
  await signUp(page);
  await expect(page.getByRole('link', { name: ar('الطلبات') }).first()).toBeVisible({ timeout: 20_000 });
};

// The top tabs (PageTabs) move between a module's parts by address; the open one is marked, and the
// browser's back button returns to the tab before.
test('top tabs open each part of a module and back returns', async ({ page }) => {
  await ready(page);
  await page.goto('/ads/events');
  const tabs = page.getByRole('navigation', { name: ar('أقسام الإعلانات والتتبع') });
  const parts: [string, string][] = [
    ['الجماهير والكتالوج', '/ads/audiences'],
    ['روابط الحملات', '/ads/links'],
    ['أداء الإعلانات', '/ads/performance'],
    ['الإعدادات', '/ads/settings'],
    ['الأحداث والتتبع', '/ads/events'],
  ];
  for (const [label, path] of parts) {
    const tab = tabs.getByRole('button', { name: ar(label) });
    await tab.click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(tab).toHaveAttribute('aria-current', 'page');
  }
  await page.goBack();
  await expect(page).toHaveURL(/\/ads\/settings$/);
});

// A shipping company's switch saves at once (owner, 2026-12-09) and survives a reload; turned back, it
// is as before.
test('a shipping company switch saves at once and survives a reload', async ({ page }) => {
  await ready(page);
  await page.goto('/shipping');
  const sw = page.getByRole('switch').first();
  await expect(sw).toBeVisible({ timeout: 20_000 });
  const before = await sw.getAttribute('aria-checked');
  for (const want of [before === 'true' ? 'false' : 'true', before ?? 'false']) {
    const saved = page.waitForResponse((r) => r.url().includes('/admin/integrations/') && r.request().method() !== 'GET');
    await page.getByRole('switch').first().click();
    expect((await saved).status()).toBeLessThan(300);
    await page.reload();
    await expect(page.getByRole('switch').first()).toHaveAttribute('aria-checked', want, { timeout: 20_000 });
  }
});

// Every connection lives in «ربط القنوات» (owner, 2026-12-10); the old ads platforms address lands
// there, and a page that needs WhatsApp sends the merchant there.
test('connections open in one page and old addresses land there', async ({ page }) => {
  await ready(page);
  await page.goto('/ads/platforms');
  await expect(page).toHaveURL(/\/channels$/);
  for (const title of ['ملخص الربط', 'واتساب', 'فيسبوك وإنستجرام', 'إعلانات تيك توك']) {
    await expect(page.getByText(ar(title), { exact: true }).first()).toBeVisible({ timeout: 20_000 });
  }
  await page.goto('/confirmation/settings');
  await page
    .getByRole('button', { name: ar('الذهاب إلى ربط القنوات') })
    .first()
    .click();
  await expect(page).toHaveURL(/\/channels$/);
});

// Notifications live in one page (owner, 2026-12-26): the bell opens it from anywhere, its tabs split
// them by kind, and no page has a notifications tab of its own.
test('the bell opens the notifications page with its tabs', async ({ page }) => {
  await ready(page);
  await page.goto('/orders');
  await expect(page.locator('main nav').getByRole('button', { name: ar('الإشعارات') })).toHaveCount(0);
  await page.locator('header').getByRole('button', { name: ar('الإشعارات') }).first().click();
  await expect(page).toHaveURL(/\/notifications$/);
  const tabs = page.getByRole('navigation', { name: ar('أقسام الإشعارات') });
  await expect(tabs.getByRole('button')).toHaveCount(7);
  await tabs.getByRole('button', { name: ar('المخزون') }).click();
  await expect(page).toHaveURL(/tab=stock/);
  await expect(page.getByText(ar('لا توجد إشعارات هنا بعد'), { exact: false })).toBeVisible({ timeout: 20_000 });
});
