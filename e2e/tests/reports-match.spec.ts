import { expect, test } from '@playwright/test';
import { order, readyStore } from './lib';

// Real orders through the order engine, then every report read back: each figure must equal what
// happened, to the piaster. Bag: price 200, cost 120; shipping 50.
//   A: 2 bags delivered (450)   B: 1 bag delivered (250)   C: cancelled   E: still new
//   D: 2 bags delivered (450), one returned in good condition by the customer's fault, return
//      shipping 36 split in half, refunded 182.
// Received = 450 + 250 + 450 - 182 = 968. Goods kept = (2 + 1 + 2 - 1) x 120 = 480.
test('reports equal what really happened: counts, received, goods cost, net', async () => {
  const s = await readyStore(120);
  const make = async (quantity: number) => {
    const res = await s.call('POST', '/admin/orders', { ...order, carrier: s.carrierId, items: [{ name: 'حقيبة', quantity, unitPrice: 200 }] });
    expect(res.status, await res.clone().text()).toBe(201);
    return (await res.json()).data.id as string;
  };
  const step = async (id: string, action: string, body: object = {}) => {
    const res = await s.call('POST', `/admin/orders/${id}/actions/${action}`, body);
    expect(res.status, `${action}: ${await res.clone().text()}`).toBe(200);
  };
  const deliver = async (id: string) => {
    await step(id, 'confirm', { channel: 'manual' });
    await step(id, 'process');
    await step(id, 'ship', { carrier: s.carrierId, trackingNumber: `TRK-${id.slice(0, 8)}` });
    await step(id, 'deliver');
  };

  const a = await make(2), b = await make(1), c = await make(1), d = await make(2);
  await make(1); // E stays new
  await deliver(a);
  await deliver(b);
  await deliver(d);
  await step(c, 'cancel', { reason: 'طلب العميل' });
  const reg = await s.call('POST', '/admin/returns', {
    case: { type: 'return', orderId: d, items: [{ name: 'حقيبة', quantity: 1, unitPrice: 200, condition: 'good' }], faultBy: 'customer', status: 'awaiting' },
    money: { shippingCost: 36, payer: 'half' },
  });
  expect(reg.status, await reg.clone().text()).toBe(201);
  await step(d, 'refund', { channel: 'فودافون كاش', to: '01001234567' });

  const read = async (path: string) => {
    const res = await s.call('GET', path);
    expect(res.status, `${path}: ${await res.clone().text()}`).toBe(200);
    return (await res.json()).data;
  };
  const ov = await read('/admin/reports/overview');
  expect({ orders: ov.orders, new: ov.new, delivered: ov.delivered, cancelled: ov.cancelled, returned: ov.returned })
    .toEqual({ orders: 5, new: 1, delivered: 3, cancelled: 1, returned: 1 }); // D, partly returned, counts as received and as returned
  expect(ov.sales).toBe(950); // 1150 of received orders less D's returned bag (200): a returned piece is not a sale
  expect(ov.received).toBe(968);
  expect(ov.toCollect).toBe(0);

  const p = await read('/admin/reports/profit');
  expect(p.received).toBe(968);
  expect(p.goods).toBe(480);
  expect(p.linesWithoutCost).toBe(0);
  expect(p.goodsEstimated).toBe(0);
  expect(p.shipmentsWithoutCost).toBe(0);
  expect(p.ads).toBe(0);
  expect(p.damaged).toBe(0);
  expect(p.income).toBe(p.received + p.returnCharges);
  expect(p.costs).toBe(p.goods + p.shipping + p.returnShipping + p.fees + p.damaged + p.ads);
  expect(p.net).toBe(p.income - p.costs);
  // No ads or damaged goods here, so the days and the carriers must add up to the whole report.
  const sum = (rows: { [k: string]: number }[], k: string) => rows.reduce((t, r) => t + r[k], 0);
  expect(sum(p.days, 'net')).toBe(p.net);
  expect(sum(p.days, 'income')).toBe(p.income);
  expect(sum(p.carriers, 'income')).toBe(p.income);
  const bag = p.products.find((r: { name: string }) => r.name === 'حقيبة');
  expect(bag.quantity).toBe(4);
  expect(bag.cost).toBe(480);

  const ins = await read('/admin/reports/insights');
  expect(ins.returns.cases).toBe(1);
  expect(ins.returns.returns).toBe(1);
  expect(ins.returns.customerFault).toBe(1);
  expect(ins.returns.products).toEqual([{ name: 'حقيبة', count: 1 }]);
  const cod = ins.payments.find((r: { plan: string }) => r.plan === 'cod');
  expect(cod.delivered).toBe(3);
  expect(cod.received).toBe(968);
  expect(ins.stock.variants).toBe(1);

  const money = await read('/admin/reports/money');
  expect(JSON.stringify(money)).not.toContain('NaN');
});
