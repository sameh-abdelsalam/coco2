import { expect, test } from '@playwright/test';
import { apiStore, order, readyStore } from './lib';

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

// The same for every record an order brings: the order, its customer and its return case, by id,
// by list, by action and in the reports.
test("a store can neither see nor move another store's order, customer, return or totals", async () => {
  const a = await readyStore();
  const b = await readyStore();
  const o = (await (await a.call('POST', '/admin/orders', { ...order, carrier: a.carrierId })).json()).data;
  for (const [action, body] of [['confirm', { channel: 'manual' }], ['process', {}], ['ship', { carrier: a.carrierId, trackingNumber: 'TRK-ISO' }], ['deliver', {}]] as const) {
    expect((await a.call('POST', `/admin/orders/${o.id}/actions/${action}`, body)).status).toBe(200);
  }
  const rc = (await (await a.call('POST', '/admin/returns', {
    case: { type: 'return', orderId: o.id, items: [{ name: 'حقيبة', quantity: 1, unitPrice: 200, condition: 'good' }], faultBy: 'customer', status: 'awaiting' },
  })).json()).data;
  const customers = await (await a.call('GET', '/admin/customers')).text();
  const customerId = /"id":"([0-9a-f-]{36})"/.exec(customers)?.[1];
  expect(customerId).toBeTruthy();

  for (const path of [`/admin/orders/${o.id}`, `/admin/customers/${customerId}`, `/admin/returns/${rc.id}`]) {
    expect((await b.call('GET', path)).status, path).toBe(404);
  }
  for (const path of ['/admin/orders', '/admin/customers', '/admin/returns']) {
    const text = await (await b.call('GET', path)).text();
    expect(text, path).not.toContain(o.id);
    expect(text, path).not.toContain(rc.id);
    expect(text, path).not.toContain(customerId!);
  }
  for (const action of ['cancel', 'refund', 'reopen']) {
    const status = (await b.call('POST', `/admin/orders/${o.id}/actions/${action}`, { reason: 'x', channel: 'cash' })).status;
    expect(status, action).toBe(404);
  }
  expect((await b.call('POST', '/admin/returns', { case: { type: 'return', orderId: o.id, items: [{ name: 'حقيبة', quantity: 1, unitPrice: 200 }], faultBy: 'store', status: 'awaiting' } })).status).toBeGreaterThanOrEqual(400);

  const ov = (await (await b.call('GET', '/admin/reports/overview')).json()).data;
  expect(ov.orders).toBe(0);
  expect(ov.received).toBe(0);
  const after = (await (await a.call('GET', `/admin/orders/${o.id}`)).json()).data;
  expect(after.deliveryStatus).toBe('partial_return');
});
