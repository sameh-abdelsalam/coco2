import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { ar, signUp } from './lib';

// Every page the dashboard declares in PAGE_METADATA (read from the source, so a new page is
// covered by itself), opened by a fresh store: no page may throw or log an error.
const META = readFileSync(fileURLToPath(new URL('../../apps/admin-dashboard/src/lib/page-metadata.ts', import.meta.url)), 'utf8');
// Each settings page too.
const TABS = readFileSync(fileURLToPath(new URL('../../apps/admin-dashboard/src/components/settings/SettingsPage.tsx', import.meta.url)), 'utf8');
const PAGES = [...META.matchAll(/^ {2}'?([a-z0-9/-]+)'?: \{/gm)]
  .map((m) => m[1])
  // Record pages need a record id (edit, details, one app): they are opened by the module tests.
  .filter((id) => !/\/(edit|details|app)$/.test(id))
  .concat([...TABS.matchAll(/\{ id: '([a-z-]+)', group:/g)].map((m) => `settings/${m[1]}`));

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
  await page.setViewportSize({ width: 1280, height: 600 }); // short, so every page scrolls
  await signUp(page);
  await expect(page.getByRole('link', { name: ar('الطلبات') }).first()).toBeVisible({ timeout: 20_000 });
  for (const id of PAGES) {
    await page.goto(`/${id}`);
    // The dashboard keeps a live updates line open, so the network never goes idle: wait for the page.
    await expect(page.locator('h1').first(), id).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(500);
    // Standing still at the end of the page, nothing may move (owner 2026-12-10: pages shook there).
    const moves = await page.evaluate(async () => {
      const se = document.scrollingElement!;
      window.scrollTo(0, se.scrollHeight);
      // Data that arrives late grows its card once (SmoothHeight) and stops; a shake never stops.
      // So wait up to 3 s for 30 still frames, then watch 60 frames: any move there is a shake.
      const frame = () => new Promise((r) => requestAnimationFrame(r));
      const at = () => `${Math.round(se.scrollTop)}/${se.scrollHeight}`;
      for (let still = 0, prev = at(), t = Date.now(); still < 30 && Date.now() - t < 3000;) {
        await frame();
        window.scrollTo(0, se.scrollHeight);
        const now = at();
        still = now === prev ? still + 1 : 0;
        prev = now;
      }
      const seen = new Set<string>();
      for (let i = 0; i < 60; i++) {
        seen.add(at());
        await frame();
      }
      return [...seen];
    });
    if (moves.length > 1) errors.push(`${id}: shakes at the end of the page (scroll/height ${moves.join(', ')})`);
  }
  expect(errors).toEqual([]);
  // The header names what is open inside the page, not only the page (owner, 2027-01-01).
  for (const [path, title] of [
    ['/settings/coco-pay', 'الإعدادات: تطبيق كوكو باي والهواتف'],
    ['/damaged', 'المرتجعات والتوالف'],
    ['/settings/profile', 'الإعدادات: بيانات الحساب'],
  ]) {
    await page.goto(path);
    await expect(page.locator('header h1'), path).toHaveText(title);
    await expect(page).toHaveTitle(new RegExp(title));
  }
});
