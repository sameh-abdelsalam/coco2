import { expect, test } from '@playwright/test';
import { order, readyStore } from './lib';

// The same money step sent many times at the same moment: exactly one may change the order, and
// the amounts must count it once.
test('20 simultaneous "delivered" clicks collect the amount once', async () => {
  const s = await readyStore();
  const o = (await (await s.call('POST', '/admin/orders', { ...order, carrier: s.carrierId })).json()).data;
  for (const [action, body] of [
    ['confirm', { channel: 'manual' }],
    ['process', {}],
    ['ship', { carrier: s.carrierId, trackingNumber: 'TRK-RACE-1' }],
  ] as const) {
    expect((await s.call('POST', `/admin/orders/${o.id}/actions/${action}`, body)).status).toBe(200);
  }
  const answers = await Promise.all(Array.from({ length: 20 }, () => s.call('POST', `/admin/orders/${o.id}/actions/deliver`, {})));
  const codes = answers.map((r) => r.status);
  expect(codes.filter((c) => c === 200).length, codes.join(',')).toBe(1);
  expect(codes.every((c) => c < 500), codes.join(',')).toBe(true);

  const got = (await (await s.call('GET', `/admin/orders/${o.id}`)).json()).data;
  expect(got.deliveryStatus).toBe('delivered');
  expect(got.moneySummary.collected).toBe(450);
  expect(got.moneySummary.net).toBe(450);
});

test('20 simultaneous refunds pay the customer back once', async () => {
  const s = await readyStore();
  const o = (await (await s.call('POST', '/admin/orders', { ...order, carrier: s.carrierId })).json()).data;
  for (const [action, body] of [
    ['confirm', { channel: 'manual' }],
    ['process', {}],
    ['ship', { carrier: s.carrierId, trackingNumber: 'TRK-RACE-2' }],
    ['deliver', {}],
  ] as const) {
    expect((await s.call('POST', `/admin/orders/${o.id}/actions/${action}`, body)).status).toBe(200);
  }
  const reg = await s.call('POST', '/admin/returns', {
    case: { type: 'return', orderId: o.id, items: [{ name: 'حقيبة', quantity: 1, unitPrice: 200, condition: 'good' }], faultBy: 'customer', status: 'awaiting' },
    money: { shippingCost: 36, payer: 'half' },
  });
  expect(reg.status).toBe(201);

  const answers = await Promise.all(
    Array.from({ length: 20 }, () => s.call('POST', `/admin/orders/${o.id}/actions/refund`, { channel: 'فودافون كاش', to: '01001234567' })),
  );
  const codes = answers.map((r) => r.status);
  expect(codes.filter((c) => c === 200).length, codes.join(',')).toBe(1);
  expect(codes.every((c) => c < 500), codes.join(',')).toBe(true);

  const got = (await (await s.call('GET', `/admin/orders/${o.id}`)).json()).data;
  expect(got.moneySummary.refunded).toBe(182);
  expect(got.refundDue).toBe(0);
  expect(got.moneySummary.net).toBe(450 - 182);
});

test('the same return registered 10 times at once is taken once', async () => {
  const s = await readyStore();
  const o = (await (await s.call('POST', '/admin/orders', { ...order, carrier: s.carrierId })).json()).data;
  for (const [action, body] of [
    ['confirm', { channel: 'manual' }],
    ['process', {}],
    ['ship', { carrier: s.carrierId, trackingNumber: 'TRK-RACE-3' }],
    ['deliver', {}],
  ] as const) {
    expect((await s.call('POST', `/admin/orders/${o.id}/actions/${action}`, body)).status).toBe(200);
  }
  const body = {
    case: { type: 'return', orderId: o.id, items: [{ name: 'حقيبة', quantity: 2, unitPrice: 200, condition: 'good' }], faultBy: 'store', status: 'awaiting' },
  };
  const codes = (await Promise.all(Array.from({ length: 10 }, () => s.call('POST', '/admin/returns', body)))).map((r) => r.status);
  expect(codes.filter((c) => c === 201).length, codes.join(',')).toBe(1);
  expect(codes.every((c) => c < 500), codes.join(',')).toBe(true);
  const cases: { orderNumber: string }[] = (await (await s.call('GET', '/admin/returns')).json()).data;
  expect(Array.isArray(cases)).toBe(true);
  expect(cases.filter((c) => c.orderNumber === (o.number ?? o.orderNumber)).length).toBe(1);
});

// Many different orders moved at the same moment: no update may be lost. 12 orders of one bag
// each, all processed, shipped and delivered in parallel: stock drops by exactly 12 and the
// received amount is exactly 12 x 250.
test('12 orders delivered in parallel: stock and received amount are exact', async () => {
  const s = await readyStore();
  const ids: string[] = [];
  for (let i = 0; i < 12; i++) {
    const res = await s.call('POST', '/admin/orders', { ...order, carrier: s.carrierId, items: [{ name: 'حقيبة', quantity: 1, unitPrice: 200 }] });
    expect(res.status, await res.clone().text()).toBe(201);
    ids.push((await res.json()).data.id);
  }
  const all = async (action: string, body: object = {}) => {
    const res = await Promise.all(ids.map((id) => s.call('POST', `/admin/orders/${id}/actions/${action}`, body)));
    for (const r of res) expect(r.status, `${action}: ${await r.clone().text()}`).toBe(200);
  };
  await all('confirm', { channel: 'manual' });
  await all('process');
  await Promise.all(ids.map(async (id, i) => {
    const r = await s.call('POST', `/admin/orders/${id}/actions/ship`, { carrier: s.carrierId, trackingNumber: `TRK-PAR-${i}` });
    expect(r.status, await r.clone().text()).toBe(200);
  }));
  await all('deliver');

  const products = (await (await s.call('GET', '/admin/products')).json()).data;
  const bag = (Array.isArray(products) ? products : products.items).find((p: { name: string }) => p.name === 'حقيبة');
  expect(bag.variants[0].stock).toBe(50 - 12);
  const ov = (await (await s.call('GET', '/admin/reports/overview')).json()).data;
  expect(ov.delivered).toBe(12);
  expect(ov.received).toBe(12 * 250);
});
