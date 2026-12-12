import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/print/subscription-invoice', () => ({ printSubscriptionInvoice: vi.fn() }));
import { paymentArrived } from '../SubscriptionSettings';

describe('paymentArrived', () => {
  it('an expired waiting window during an active renewal is not a payment', () => {
    expect(paymentArrived({ waiting: true, until: 1000 }, false, true, 1000)).toBe(false);
  });
  it('paid-until moving later after the wait is a payment', () => {
    expect(paymentArrived({ waiting: true, until: 1000 }, false, true, 2000)).toBe(true);
    expect(paymentArrived({ waiting: true, until: 0 }, false, true, 2000)).toBe(true);
  });
  it('no wait, still waiting, or inactive never announces', () => {
    expect(paymentArrived({ waiting: false, until: 0 }, false, true, 2000)).toBe(false);
    expect(paymentArrived({ waiting: true, until: 0 }, true, true, 2000)).toBe(false);
    expect(paymentArrived({ waiting: true, until: 0 }, false, false, 2000)).toBe(false);
  });
});
