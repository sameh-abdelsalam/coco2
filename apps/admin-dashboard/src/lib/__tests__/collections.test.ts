import { describe, expect, it } from 'vitest';
import { heldTile } from '@/lib/collections-store';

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
