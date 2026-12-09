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
  await page.goto('/ads/platforms');
  const tabs = page.getByRole('navigation', { name: ar('أقسام الإعلانات والتتبع') });
  const parts: [string, string][] = [
    ['الأحداث والتتبع', '/ads/events'],
    ['الجماهير والكتالوج', '/ads/audiences'],
    ['روابط الحملات', '/ads/links'],
    ['أداء الإعلانات', '/ads/performance'],
    ['ربط المنصات', '/ads/platforms'],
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

// A payment method's switch saves at once (owner, 2026-12-09) and survives a reload; turned back, it
// is as before.
test('a payment method switch saves at once and survives a reload', async ({ page }) => {
  await ready(page);
  await page.goto('/payments');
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
