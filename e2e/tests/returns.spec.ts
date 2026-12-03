import { expect, test } from '@playwright/test';
import { order, readyStore } from './lib';

// A delivered COD order (2 bags x 200 + 50 shipping = 450 collected) with one bag returned by the
// customer's fault, return shipping 36 split in half: the store owes 200 - 18 = 182.
test('a partial return owes the customer the right amount, refuses extra pieces, and is refunded once', async () => {
  const s = await readyStore();
  const o = (await (await s.call('POST', '/admin/orders', { ...order, carrier: s.carrierId })).json()).data;
  const step = async (action: string, body: object = {}) => {
    const res = await s.call('POST', `/admin/orders/${o.id}/actions/${action}`, body);
    expect(res.status, `${action}: ${await res.clone().text()}`).toBe(200);
    return (await res.json()).data;
  };
  await step('confirm', { channel: 'manual' });
  await step('process');
  await step('ship', { carrier: s.carrierId, trackingNumber: 'TRK-RET-1' });
  await step('deliver');

  const bag = (quantity: number) => [{ name: 'حقيبة', quantity, unitPrice: 200, condition: 'good' }];
  const reg = await s.call('POST', '/admin/returns', {
    case: { type: 'return', orderId: o.id, items: bag(1), faultBy: 'customer', status: 'awaiting' },
    money: { shippingCost: 36, payer: 'half' },
  });
  expect(reg.status, await reg.clone().text()).toBe(201);
  const rc = (await reg.json()).data;
  expect(rc.number).toMatch(/^RT-\d+$/);
  expect(rc.moneyStatus).toBe('refund_pending');

  let got = (await (await s.call('GET', `/admin/orders/${o.id}`)).json()).data;
  expect(got.deliveryStatus).toBe('partial_return');
  expect(got.refundDue).toBe(182);

  // Two more bags than are left in the order are refused.
  const over = await s.call('POST', '/admin/returns', {
    case: { type: 'return', orderId: o.id, items: bag(2), faultBy: 'customer', status: 'awaiting' },
  });
  expect(over.status).toBe(422);

  got = await step('refund', { channel: 'فودافون كاش', to: '01001234567' });
  expect(got.refundDue).toBe(0);
  expect(got.moneySummary.refunded).toBe(182);

  // Refunding again is refused: the amount is paid back only once.
  expect((await s.call('POST', `/admin/orders/${o.id}/actions/refund`, { channel: 'فودافون كاش', to: '01001234567' })).status).toBeGreaterThanOrEqual(400);
});
