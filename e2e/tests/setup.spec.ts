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

  // Moving between steps swaps only the step: the list of steps is never drawn again.
  await steps.evaluate((el) => el.setAttribute('data-same', ''));
  await steps.getByRole('button').nth(1).click();
  await expect(page).toHaveURL(/\/setup\/products$/);
  await page.getByRole('button', { name: ar('السابق') }).click();
  await expect(page).toHaveURL(/\/setup\/store$/);
  await expect(steps).toHaveAttribute('data-same', '');

  // Cash on delivery is on in every new store, so the step is done from the start.
  await page.goto('/setup/payments');
  await expect(page.getByText(ar('مفعّلة دائمًا')).first()).toBeVisible({ timeout: 15_000 });
  await expect(steps.locator('[aria-current="page"]')).toContainText('تمت', { timeout: 15_000 });

  // Another page: the floating icon is at the bottom left of every screen, inside it, on a long page and a short one.
  const bar = page.getByRole('button', { name: ar('إكمال تجهيز المتجر') });
  for (const path of ['/orders', '/settings', '/suspect-orders']) {
    await page.goto(path);
    await expect(bar).toBeVisible({ timeout: 15_000 });
    for (const [width, height] of [
      [320, 568],
      [375, 812],
      [812, 375],
      [768, 1024],
      [1024, 768],
      [1440, 900],
    ]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(300);
      const box = (await bar.boundingBox())!;
      const where = `${path} ${width}x${height}`;
      expect(height - box.y - box.height, where).toBeGreaterThanOrEqual(8);
      expect(height - box.y - box.height, where).toBeLessThanOrEqual(16);
      expect(box.x, where).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, where).toBeLessThanOrEqual(24 + 48);
    }
  }

  // It returns to the first step left.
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
