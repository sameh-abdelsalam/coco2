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
    ['روابط الحملات', '/ads/links'],
    ['أداء الإعلانات', '/ads/performance'],
    ['الأحداث والتتبع', '/ads/events'],
  ];
  for (const [label, path] of parts) {
    const tab = tabs.getByRole('button', { name: ar(label) });
    await tab.click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(tab).toHaveAttribute('aria-current', 'page');
  }
  await page.goBack();
  await expect(page).toHaveURL(/\/ads\/performance$/);
});

// The pages that moved into the settings (owner, 2027-01-02): an old link still lands on them.
test('old addresses land on their settings page', async ({ page }) => {
  await ready(page);
  for (const [from, to] of [
    ['/payments', '/settings/cod'],
    ['/shipping', '/settings/shipping'],
    ['/team', '/settings/team'],
    ['/channels?platform=tiktok', '/settings/platforms'],
    ['/confirmation/settings', '/settings/confirmation'],
    ['/returns?view=settings', '/settings/policy'],
    ['/setup', '/'],
  ]) {
    await page.goto(from);
    await expect(page, from).toHaveURL(new RegExp(`${to}(\\?.*)?$`), { timeout: 20_000 });
    await expect(page.locator('h1').first(), from).toBeVisible();
  }
});

// On a phone the settings are a list, and each page opens alone with a way back to it.
test('settings on a phone open one page at a time', async ({ page }) => {
  await ready(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/settings');
  const list = page.getByRole('navigation', { name: ar('كل الإعدادات') });
  await list.getByRole('button', { name: ar('تنبيه المخزون') }).click();
  await expect(page).toHaveURL(/\/settings\/stock$/);
  await expect(list).toBeHidden();
  await page.getByRole('button', { name: ar('كل الإعدادات') }).click();
  await expect(list).toBeVisible();
});

// A phone asking for the desktop site (980px) gets the computer's layout: the list beside the open page (owner, 2027-01-02).
test('settings on a phone asking for the desktop site show the list and the page together', async ({ page }) => {
  await ready(page);
  await page.setViewportSize({ width: 980, height: 1743 });
  await page.goto('/settings');
  const list = page.getByRole('navigation', { name: ar('كل الإعدادات') });
  await expect(list).toBeVisible();
  await expect(page.getByText(ar('رابط متجرك')).first()).toBeVisible();
  await list.getByRole('button', { name: ar('تنبيه المخزون') }).click();
  await expect(page.getByText(ar('التنبيه عند بقاء')).first()).toBeVisible();
  await expect(list).toBeVisible();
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
