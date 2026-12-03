import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { ar, signUp } from './lib';

// Every page the dashboard declares in PAGE_METADATA (read from the source, so a new page is
// covered by itself), opened by a fresh store: no page may throw or log an error.
const META = readFileSync(fileURLToPath(new URL('../../apps/admin-dashboard/src/lib/page-metadata.ts', import.meta.url)), 'utf8');
const PAGES = [...META.matchAll(/^ {2}'?([a-z0-9/-]+)'?: \{/gm)]
  .map((m) => m[1])
  // Record pages need a record id (edit, details, one app): they are opened by the module tests.
  .filter((id) => !/\/(edit|details|app)$/.test(id));

test('every dashboard page opens without an error', async ({ page }) => {
  test.setTimeout(PAGES.length * 10_000 + 60_000);
  expect(PAGES.length).toBeGreaterThan(10);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`${page.url()}: ${e.message}`));
  // A failed request is named by its own address (a console line only says a resource failed).
  page.on('response', (r) => {
    if (r.status() >= 500) errors.push(`${r.status()} ${r.request().method()} ${r.url()} (on ${page.url()})`);
  });
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(`${page.url()}: ${m.text()}`);
  });
  await signUp(page);
  await expect(page.getByRole('link', { name: ar('الطلبات') }).first()).toBeVisible({ timeout: 20_000 });
  for (const id of PAGES) {
    await page.goto(id === 'home' ? '/' : `/${id}`);
    // The dashboard keeps a live updates line open, so the network never goes idle: wait for the page.
    await expect(page.locator('h1').first(), id).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(500);
  }
  expect(errors).toEqual([]);
});
