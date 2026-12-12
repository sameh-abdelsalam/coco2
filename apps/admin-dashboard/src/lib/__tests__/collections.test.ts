import { describe, expect, it } from 'vitest';
import { heldTile, remitErrors } from '@/lib/collections-store';

describe('heldTile', () => {
  it('counts money held by couriers as well as shipping companies', () => {
    const summary = {
      heldCompanies: { amount: 0, count: 0 },
      heldCouriers: { amount: 5000, count: 4 },
      notCollected: { amount: 0, count: 0 },
      remittedThisMonth: { amount: 0, count: 0 },
    };
    expect(heldTile(summary)).toEqual({ amount: 5000, count: 4 });
  });

  it('adds both holders together', () => {
    const summary = {
      heldCompanies: { amount: 1000, count: 2 },
      heldCouriers: { amount: 500, count: 1 },
      notCollected: { amount: 0, count: 0 },
      remittedThisMonth: { amount: 0, count: 0 },
    };
    expect(heldTile(summary)).toEqual({ amount: 1500, count: 3 });
  });
});

describe('remitErrors', () => {
  it('accepts a normal handover', () => {
    expect(remitErrors(1000, 940, 60)).toEqual({});
  });

  it('names the real reason when fees eat the whole collected amount', () => {
    expect(remitErrors(100, 0, 100).received).toContain('الرسوم تساوي المبلغ المحصَّل');
    expect(remitErrors(100, 0, 120).received).toContain('الرسوم تساوي المبلغ المحصَّل');
  });

  it('refuses more than was collected and negative fees', () => {
    expect(remitErrors(100, 90, 20).received).toBeTruthy();
    expect(remitErrors(100, 90, -5).fees).toBeTruthy();
  });
});
