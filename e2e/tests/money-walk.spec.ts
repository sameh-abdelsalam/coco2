import { expect, test } from '@playwright/test';
import { order, readyStore } from './lib';

// Random walks over the order engine (property testing): many COD orders, each moved through a
// random road of the steps the server itself offers, with a model kept here of every amount that
// should exist. After every step the server's figures must equal the model to the piaster, and the
// money rules must hold. A failing walk prints its seed and road so it can be replayed.

type Step = { action: string; body: object };

function rng(seed: number) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 0x100000000;
  };
}

const BODIES: Record<string, (carrier: string) => object> = {
  confirm: () => ({ channel: 'manual' }),
  process: () => ({}),
  ship: (carrier) => ({ carrier, trackingNumber: `TRK-${Math.random().toString(36).slice(2, 8)}` }),
  deliver: () => ({}),
  cancel: () => ({ reason: 'اختبار' }),
  refund: () => ({ channel: 'فودافون كاش', to: '01001234567' }),
};

test('300 random steps over 30 orders keep every amount exactly right', async () => {
  test.setTimeout(240_000);
  const seed = Number(process.env.WALK_SEED || Date.now() % 1_000_000);
  const rand = rng(seed);
  const s = await readyStore();
  const road: string[] = [];

  for (let n = 0; n < 30; n++) {
    const quantity = 1 + Math.floor(rand() * 3);
    const created = await s.call('POST', '/admin/orders', { ...order, carrier: s.carrierId, items: [{ name: 'حقيبة', quantity, unitPrice: 200 }] });
    expect(created.status, `seed ${seed}`).toBe(201);
    let o = (await created.json()).data;
    const total = quantity * 200 + 50;
    expect(o.total, `seed ${seed}`).toBe(total);

    // The model: what must have been collected and paid back, and how many pieces are left.
    let collected = 0;
    let refunded = 0;
    let returnable = 0;

    for (let k = 0; k < 10; k++) {
      const offered: string[] = (o.actions ?? []).filter((a: { blocked: string | null }) => !a.blocked).map((a: { id: string }) => a.id);
      // Refusal and return are registered from the returns window (as the dashboard does), not as steps.
      const choices = offered.filter((a) => a in BODIES || a === 'return' || a === 'refuse');
      if (choices.length === 0) break;
      const action = choices[Math.floor(rand() * choices.length)];
      road.push(`${o.number ?? o.orderNumber}:${action}`);
      const where = `seed ${seed} road ${road.slice(-12).join(' ')}`;

      if (action === 'refuse') {
        const res = await s.call('POST', '/admin/returns', {
          case: { type: 'refusal', orderId: o.id, items: [{ name: 'حقيبة', quantity, unitPrice: 200, condition: 'good' }], faultBy: 'customer', status: 'awaiting' },
        });
        expect(res.status, `${where}: ${await res.clone().text()}`).toBe(201);
      } else if (action === 'return') {
        if (returnable === 0) continue;
        const pieces = 1 + Math.floor(rand() * returnable);
        const res = await s.call('POST', '/admin/returns', {
          case: { type: 'return', orderId: o.id, items: [{ name: 'حقيبة', quantity: pieces, unitPrice: 200, condition: 'good' }], faultBy: 'store', status: 'awaiting' },
        });
        expect(res.status, `${where}: ${await res.clone().text()}`).toBe(201);
        returnable -= pieces;
      } else {
        const before = o;
        const res = await s.call('POST', `/admin/orders/${o.id}/actions/${action}`, BODIES[action](s.carrierId));
        expect(res.status, `${where}: ${await res.clone().text()}`).toBe(200);
        if (action === 'deliver') {
          collected += before.moneySummary.dueOnDelivery;
          returnable = quantity;
        }
        if (action === 'refund') refunded += before.refundDue;
      }
      o = (await (await s.call('GET', `/admin/orders/${o.id}`)).json()).data;
      const m = o.moneySummary;

      // The server's figures equal the model.
      expect(m.collected, `${where}: collected`).toBe(collected);
      expect(m.refunded, `${where}: refunded`).toBe(refunded);
      expect(m.net, `${where}: net`).toBe(collected - refunded);
      expect(o.total, `${where}: the price never moves with a status step`).toBe(total);
      // The money rules.
      expect(o.refundDue, `${where}: owed never negative`).toBeGreaterThanOrEqual(0);
      expect(o.refundDue + refunded, `${where}: never owe more than was received`).toBeLessThanOrEqual(collected);
      expect(m.dueOnDelivery, `${where}: due never negative`).toBeGreaterThanOrEqual(0);
      if (o.deliveryStatus === 'cancelled_before_ship' || o.deliveryStatus === 'delivery_refused') {
        expect(collected, `${where}: nothing collected on an undelivered order`).toBe(0);
      }
    }
  }
});
