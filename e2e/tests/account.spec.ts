import { expect, test } from '@playwright/test';
import { ar, signUp, uniquePhone } from './lib';

test('a new merchant signs up with the WhatsApp code and reaches the dashboard', async ({ page }) => {
  await signUp(page);
  await expect(page.getByRole('link', { name: ar('الطلبات') }).first()).toBeVisible({ timeout: 20_000 });
});

test('a wrong code is refused and no store is opened', async ({ page }) => {
  await page.goto('/?signup=1');
  const email = `wrong-${Date.now()}@e2e.test`;
  await page.locator('input[autocomplete="organization"]').fill('متجر خطأ');
  await page.locator('input[autocapitalize="none"]').fill(`wrong-${Date.now()}`);
  // Sign-up is one step at a time (owner, 2026-12-13): store, you, sign-in, code.
  await page.getByRole('button', { name: ar('التالي') }).click();
  await page.locator('input[autocomplete="name"]').fill('تاجر');
  await page.locator('input[autocomplete="tel"]').fill(uniquePhone());
  await page.getByRole('button', { name: ar('التالي') }).click();
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[autocomplete="new-password"]').fill('Strong-pass-123');
  await page.getByRole('button', { name: ar('إرسال كود التأكيد') }).click();
  await page.locator('input[autocomplete="one-time-code"]').fill('000000');
  // Wait for the server's answer itself: it must refuse, before the screen is checked.
  const answer = page.waitForResponse((r) => r.url().includes('/auth/signup/verify'));
  await page.getByRole('button', { name: ar('تأكيد وإنشاء المتجر') }).click();
  expect((await answer).status()).toBeGreaterThanOrEqual(400);
  await expect(page.locator('input[autocomplete="one-time-code"]')).toBeVisible();
  await expect(page.getByRole('link', { name: ar('الطلبات') })).toHaveCount(0);
});

test('sign out, then sign in again with the same password', async ({ page }) => {
  const owner = await signUp(page);
  await expect(page.getByRole('link', { name: ar('الطلبات') }).first()).toBeVisible({ timeout: 20_000 });
  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
  await page.goto('/');
  await page.locator('input[type="tel"]').fill(owner.phone);
  await page.locator('input[type="password"]').fill(owner.password);
  await page.locator('button[type="submit"]').click();
  await expect(page.getByRole('link', { name: ar('الطلبات') }).first()).toBeVisible({ timeout: 20_000 });
});

test('signing out in one tab signs the other open tab out too', async ({ page }) => {
  await signUp(page);
  await expect(page.getByRole('link', { name: ar('الطلبات') }).first()).toBeVisible({ timeout: 20_000 });
  const other = await page.context().newPage();
  await other.goto('/');
  await expect(other.getByRole('link', { name: ar('الطلبات') }).first()).toBeVisible({ timeout: 20_000 });
  await page
    .getByRole('button', { name: ar('تسجيل الخروج') })
    .first()
    .click();
  await expect(page.locator('input[type="password"]')).toBeVisible({ timeout: 20_000 });
  await expect(other.locator('input[type="password"]')).toBeVisible({ timeout: 20_000 });
});
