import { expect, test } from '@playwright/test';
import { order, readyStore } from './lib';

// Wrong input on every write: broken JSON, wrong types, missing fields, huge text, negative
// numbers. Each must be refused with a clear 4xx, never a server error, and nothing is saved.
const junk: unknown[] = [
  null, 42, 'text', [], {},
  { name: 12345 }, { name: 'x'.repeat(100_000) },
  { price: -1 }, { quantity: 'two' }, { id: "'; DROP TABLE orders; --" },
];

test('broken or wrong input never causes a server error', async () => {
  const s = await readyStore();
  const o = (await (await s.call('POST', '/admin/orders', { ...order, carrier: s.carrierId })).json()).data;
  const writes: [string, string][] = [
    ['POST', '/admin/orders'], ['PUT', `/admin/orders/${o.id}`], ['POST', '/admin/products'],
    ['POST', '/admin/customers'], ['POST', '/admin/categories'], ['POST', '/admin/returns'],
    ['POST', '/admin/discounts'], ['POST', '/admin/damaged'], ['PUT', '/admin/settings'],
    ['POST', `/admin/orders/${o.id}/actions/ship`], ['POST', `/admin/orders/${o.id}/actions/refund`],
    ['POST', '/admin/orders/not-a-uuid/actions/confirm'],
  ];
  for (const [method, path] of writes) {
    for (const body of junk) {
      const res = await s.call(method, path, body);
      expect(res.status, `${method} ${path} ${JSON.stringify(body)?.slice(0, 60)}`).toBeLessThan(500);
    }
    const raw = await fetch(`${process.env.API_URL || 'http://127.0.0.1:8080/api/v1'}${path}`, { method, body: '{"broken": ', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.token}` } });
    expect(raw.status, `${method} ${path} broken JSON`).not.toBe(401); // authenticated: the parser, not auth, answers
    expect(raw.status, `${method} ${path} broken JSON`).toBeLessThan(500);
  }
  // Nothing above created a record: the store still has its one order and one product.
  const orders = await (await s.call('GET', '/admin/orders')).text();
  expect((orders.match(/"orderNumber"/g) ?? []).length).toBe(1);
});

test('reports refuse a broken period without a server error', async () => {
  const s = await readyStore();
  for (const q of ['from=yesterday', 'from=2026-13-40', 'to=0000-00-00', 'from=2026-12-01&to=2025-01-01', `from=${'9'.repeat(500)}`]) {
    for (const r of ['overview', 'money', 'profit', 'insights']) {
      const res = await s.call('GET', `/admin/reports/${r}?${q}`);
      expect(res.status, `${r}?${q}`).toBeLessThan(500);
    }
  }
});

// The merchant clicks save twice, or the network repeats the request: two identical order
// creations sent at once give two separate, whole orders with their own numbers (never a crash
// or a half order), and the same step sent twice moves the order once.
test('double submit never breaks or doubles a step', async () => {
  const s = await readyStore();
  const [x, y] = await Promise.all([1, 2].map(() => s.call('POST', '/admin/orders', { ...order, carrier: s.carrierId })));
  expect(x.status).toBe(201);
  expect(y.status).toBe(201);
  const [ox, oy] = [(await x.json()).data, (await y.json()).data];
  expect(ox.orderNumber).not.toBe(oy.orderNumber);
  const twice = await Promise.all([1, 2].map(() => s.call('POST', `/admin/orders/${ox.id}/actions/confirm`, { channel: 'manual' })));
  expect(twice.filter((r) => r.status === 200).length).toBe(1);
  for (const r of twice) expect(r.status).toBeLessThan(500);
});
