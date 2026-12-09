import { expect, test } from '@playwright/test';
import { ar, signUp } from './lib';

// The top tabs (PageTabs) move between a module's parts by address, and the browser's back button
// returns to the tab before.
test('top tabs open each part of a module and back returns', async ({ page }) => {
  await signUp(page);
  await page.goto('/ads/platforms');
  const tabs = page.getByRole('navigation', { name: ar('أقسام الإعلانات والتتبع') });
  await expect(tabs).toBeVisible({ timeout: 20_000 });
  const links = tabs.getByRole('link');
  const n = await links.count();
  expect(n).toBeGreaterThan(1);
  for (let i = 0; i < n; i++) {
    const href = (await links.nth(i).getAttribute('href')) ?? '';
    await links.nth(i).click();
    await expect(page).toHaveURL(new RegExp(`${href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
  }
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${(await links.nth(n - 2).getAttribute('href')) ?? ''}$`));
});

// A payment method's switch saves at once (owner, 2026-12-09) and survives a reload; turned back, it
// is as before.
test('a payment method switch saves at once and survives a reload', async ({ page }) => {
  await signUp(page);
  await page.goto('/payments');
  const sw = page.getByRole('switch').first();
  await expect(sw).toBeVisible({ timeout: 20_000 });
  const before = await sw.getAttribute('aria-checked');
  for (const want of [before === 'true' ? 'false' : 'true', before ?? 'false']) {
    const saved = page.waitForResponse((r) => r.url().includes('/admin/integrations/') && r.request().method() !== 'GET');
    await sw.click();
    expect((await saved).status()).toBeLessThan(300);
    await page.reload();
    await expect(page.getByRole('switch').first()).toHaveAttribute('aria-checked', want, { timeout: 20_000 });
  }
});
