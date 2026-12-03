import { expect, test } from '@playwright/test';
import { apiStore } from './lib';

// One store must never read or change another store's records (row security on every table).
test("a store can neither see nor change another store's product", async () => {
  const a = await apiStore();
  const b = await apiStore();

  const created = await a.call('POST', '/admin/products', {
    name: 'قميص الاختبار',
    code: 'E2E-1',
    category: '',
    status: 'published',
    variants: [{ name: 'افتراضي', sku: 'E2E-1', price: 150, stock: 5 }],
  });
  expect(created.status, await created.clone().text()).toBeLessThan(300);
  const product = (await created.json()).data;
  expect(product.id).toBeTruthy();

  expect((await a.call('GET', `/admin/products/${product.id}`)).status).toBe(200);

  expect((await b.call('GET', `/admin/products/${product.id}`)).status).toBe(404);
  // B itself is signed in and works (so the refusals below are isolation, not a broken session).
  const listB = await b.call('GET', '/admin/products');
  expect(listB.status).toBe(200);
  expect(await listB.text()).not.toContain(product.id);
  expect((await b.call('PUT', `/admin/products/${product.id}`, { ...product, name: 'مسروق' })).status).toBe(404);
  expect((await b.call('DELETE', `/admin/products/${product.id}`)).status).toBe(404);

  const after = (await (await a.call("GET", `/admin/products/${product.id}`)).json()).data;
  expect(after.name).toBe('قميص الاختبار');
});

test('a request without a sign-in is refused on every admin list', async () => {
  for (const path of ['/admin/orders', '/admin/products', '/admin/customers', '/admin/returns', '/admin/collections', '/admin/reports/overview']) {
    const res = await fetch(`${process.env.API_URL || 'http://127.0.0.1:8080/api/v1'}${path}`);
    expect(res.status, path).toBe(401);
  }
});
