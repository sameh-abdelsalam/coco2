import { expect, test } from '@playwright/test';
import { ar, dbValue, openCart, STORE } from './lib';

// A store with more products than it reads when it opens (100): the rest comes as it is asked for.

test('a big store opens with its newest products and reaches every other one', async ({ page }) => {
  const s = await openCart(page);
  const made = await s.call('POST', '/admin/categories', { name: 'أصناف', slug: 'items', status: 'published' });
  expect(made.status, await made.clone().text()).toBeLessThan(300);
  // «صنف 1» is the newest of 130 and «صنف 130» the oldest.
  dbValue(`WITH t AS (SELECT id FROM tenants WHERE slug = '${s.slug}'),
    p AS (INSERT INTO products (tenant_id, name, code, category_name, status, number, created_at)
      SELECT t.id, 'صنف ' || n, 'ITEM-' || n, 'أصناف', 'published', 'PR-' || (5000 + n), now() - make_interval(hours => n) FROM t, generate_series(1, 130) n RETURNING id, tenant_id, code)
    INSERT INTO product_variants (tenant_id, product_id, name, sku, price_piasters, stock) SELECT tenant_id, id, 'افتراضي', code, 10000, 5 FROM p`);
  const old = dbValue(`SELECT p.id FROM products p JOIN tenants t ON t.id = p.tenant_id WHERE t.slug = '${s.slug}' AND p.code = 'ITEM-130'`);

  const asked: string[] = [];
  page.on('request', (r) => r.url().includes('/storefront/products') && asked.push(r.url()));
  const items = page.locator('a[href*="/product/"]');

  // The catalog is kept for some seconds, so the category is opened until it shows them.
  await expect(async () => {
    await page.goto(`${STORE}/${s.slug}/category/items`);
    await expect(page.getByText('130 منتجًا')).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
  await expect(items).toHaveCount(48);
  for (const n of [96, 130]) {
    await page.getByRole('button', { name: ar('عرض المزيد') }).click();
    await expect(items).toHaveCount(n);
  }
  expect(asked.filter((u) => !u.includes('category=')).every((u) => u.includes('limit=100&page=1')), asked.join('\n')).toBe(true);

  await page.locator('#category-price-filter').selectOption('above2000');
  await expect(items).toHaveCount(0);
  await page.goto(`${STORE}/${s.slug}/search?q=${encodeURIComponent('130 صنف')}`);
  await expect(items).toHaveCount(1);

  await page.goto(`${STORE}/${s.slug}/product/${old}`);
  await expect(page.getByRole('heading', { name: 'صنف 130' }).first()).toBeVisible();
  await expect(page).toHaveTitle(/صنف 130/);
  await page.goto(`${STORE}/${s.slug}/product/00000000-0000-4000-8000-000000000000`);
  await expect(page.getByText(ar('غير موجود')).first()).toBeVisible();
});
