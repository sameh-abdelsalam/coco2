import { expect, test } from '@playwright/test';
import { ar, signUp } from './lib';

// The guided setup (owner, 2026-12-25): the first page after sign-up, a floating button while
// something is missing, and the owner's choice whether it opens by itself.
test('a new store is set up step by step until it can take orders', async ({ page }) => {
  test.setTimeout(180_000);
  await signUp(page);
  await expect(page).toHaveURL(/\/setup\/store$/, { timeout: 20_000 });
  const steps = page.getByRole('navigation', { name: ar('خطوات تجهيز المتجر') });
  await expect(steps.getByRole('button')).toHaveCount(10);

  // Every step opens with its settings.
  for (const id of ['store', 'products', 'shipping', 'payments', 'confirmation', 'customers', 'channels', 'carts', 'design', 'account']) {
    await page.goto(`/setup/${id}`);
    await expect(steps.locator('[aria-current="page"]'), id).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('section').nth(1), id).toBeVisible();
  }

  // Cash on delivery turned on inside the step finishes it.
  await page.goto('/setup/payments');
  await page.getByRole('switch').first().click();
  await expect(steps.locator('[aria-current="page"]')).toContainText('تمت', { timeout: 15_000 });

  // Another page: the button is there and returns to the first step left.
  await page.goto('/orders');
  await page.getByRole('button', { name: ar('إكمال تجهيز المتجر') }).click();
  await expect(page).toHaveURL(/\/setup\/store$/);

  // The owner turns off opening by itself: the dashboard opens on home, and the button stays.
  const saved = page.waitForResponse((r) => r.url().includes('/admin/settings') && r.request().method() === 'PUT');
  await page.getByRole('button', { name: ar('عدم فتح هذه الصفحة') }).click();
  expect((await saved).status()).toBeLessThan(300);
  await page.goto('/');
  await expect(page.getByRole('button', { name: ar('إكمال تجهيز المتجر') })).toBeVisible({ timeout: 20_000 });
  await expect(page).not.toHaveURL(/setup/);
});
