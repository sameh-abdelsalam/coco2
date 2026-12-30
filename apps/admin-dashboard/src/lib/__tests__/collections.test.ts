import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCollection } from '@/lib/collection';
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

  it('accepts decimals that add up exactly', () => {
    expect(remitErrors(0.3, 0.1, 0.2)).toEqual({});
  });

  it('refuses more than was collected and negative fees', () => {
    expect(remitErrors(100, 90, 20).received).toBeTruthy();
    expect(remitErrors(100, 90, -5).fees).toBeTruthy();
  });
});

describe('collection remove', () => {
  afterEach(() => vi.useRealTimers());

  it('drops a removed record after the fade-out', () => {
    vi.useFakeTimers();
    const store = createCollection([{ id: 'a' }, { id: 'b' }]);
    store.remove(['a']);
    expect(store.getAll().map((x) => x.id)).toEqual(['a', 'b']); // still fading
    vi.advanceTimersByTime(140);
    expect(store.getAll().map((x) => x.id)).toEqual(['b']);
  });

  it('a change to another record does not bring it back', () => {
    vi.useFakeTimers();
    const store = createCollection([
      { id: 'a', n: 1 },
      { id: 'b', n: 1 },
    ]);
    store.remove(['a']);
    store.update('b', { n: 2 });
    vi.advanceTimersByTime(1000);
    expect(store.getAll()).toEqual([{ id: 'b', n: 2 }]);
  });

  it('keeps a record that comes back inside the fade-out window', () => {
    vi.useFakeTimers();
    const store = createCollection([{ id: 'a' }, { id: 'b' }]);
    store.remove(['a']);
    store.add({ id: 'a' }); // a live read or an undo brings it back at once
    vi.advanceTimersByTime(1000);
    expect(store.getAll().map((x) => x.id)).toEqual(['a', 'b']);
    store.remove(['b']);
    store.set([{ id: 'a' }, { id: 'b' }]); // a whole-list read that still holds it
    vi.advanceTimersByTime(1000);
    expect(store.getAll().map((x) => x.id)).toEqual(['a', 'b']);
  });
});
