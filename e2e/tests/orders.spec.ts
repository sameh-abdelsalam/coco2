import { expect, test } from '@playwright/test';
import { order, readyStore } from './lib';

// The whole delivery road of a cash-on-delivery order through the server's order engine, with the
// amounts checked to the piaster at the end.
test('a COD order goes new -> confirmed -> processing -> shipped -> delivered and is paid in full', async () => {
  const s = await readyStore();
  const created = await s.call('POST', '/admin/orders', { ...order, carrier: s.carrierId });
  expect(created.status, await created.clone().text()).toBe(201);
  const o = (await created.json()).data;
  expect(o.number ?? o.orderNumber).toMatch(/^OR-\d+$/);
  expect(o.total).toBe(450);
  expect(o.deliveryStatus).toBe('new');

  const step = async (action: string, body: object = {}) => {
    const res = await s.call('POST', `/admin/orders/${o.id}/actions/${action}`, body);
    expect(res.status, `${action}: ${await res.clone().text()}`).toBe(200);
    return (await res.json()).data;
  };
  expect((await step('confirm', { channel: 'manual' })).deliveryStatus).toBe('confirmed');
  expect((await step('process')).deliveryStatus).toBe('processing');
  expect((await step('ship', { carrier: s.carrierId, trackingNumber: 'TRK-E2E-1' })).deliveryStatus).toBe('shipped');
  const done = await step('deliver');
  expect(done.deliveryStatus).toBe('delivered');
  expect(done.total).toBe(450);
  expect(['collected_by_courier', 'paid']).toContain(done.paymentStatus);
});

test('the engine refuses a step that is not allowed from the current status', async () => {
  const s = await readyStore();
  const o = (await (await s.call('POST', '/admin/orders', { ...order, carrier: s.carrierId })).json()).data;
  for (const action of ['deliver', 'ship', 'refuse', 'return']) {
    const res = await s.call('POST', `/admin/orders/${o.id}/actions/${action}`, {});
    expect(res.status, action).toBeGreaterThanOrEqual(400);
    expect(res.status, action).toBeLessThan(500);
  }
  const still = (await (await s.call('GET', `/admin/orders/${o.id}`)).json()).data;
  expect(still.deliveryStatus).toBe('new');
});

test('a cancelled order cannot be shipped and wrong input is refused, never a server error', async () => {
  const s = await readyStore();
  const o = (await (await s.call('POST', '/admin/orders', { ...order, carrier: s.carrierId })).json()).data;
  expect((await s.call('POST', `/admin/orders/${o.id}/actions/cancel`, { reason: 'طلب العميل' })).status).toBe(200);
  expect((await s.call('POST', `/admin/orders/${o.id}/actions/process`, {})).status).toBeGreaterThanOrEqual(400);

  const good = { ...order, carrier: s.carrierId };
  const bad = [
    { ...good, customerPhone: '123' },
    { ...good, items: [] },
    { ...good, items: [{ name: 'حقيبة', quantity: -1, unitPrice: 200 }] },
    { ...good, customerName: '' },
  ];
  for (const body of bad) {
    const res = await s.call('POST', '/admin/orders', body);
    expect(res.status, JSON.stringify(body)).toBeGreaterThanOrEqual(400);
    expect(res.status, JSON.stringify(body)).toBeLessThan(500);
  }

  // The server never trusts a price sent with the order: a wrong one is replaced by the catalog's.
  const priced = await s.call('POST', '/admin/orders', { ...good, items: [{ name: 'حقيبة', quantity: 1, unitPrice: -10 }] });
  expect(priced.status).toBe(201);
  expect((await priced.json()).data.total).toBe(250);
});
