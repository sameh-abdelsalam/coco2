import { describe, expect, it } from 'vitest';
import { numberMatches, pageOfNumber, parseNumber } from '@/lib/record-numbers';
import { applyAccountAction, depositShortfall, isLowBalance, usesOwed, validateBilling } from '@/lib/carrier-billing';
import { overlaps, servedElsewhere, servesGovernorate, servingMethodId } from '@/lib/shipping-coverage';
import { prepayFromSettings, prepaySummary, validatePrepay } from '@/lib/payment-prepay';
import type { Integration, ShippingBilling } from '@/lib/integrations-store';

describe('record numbers', () => {
  it('reads every spelling of a number and refuses others', () => {
    expect(parseNumber('or-10401')).toBe('OR-10401');
    expect(parseNumber(' OR 10401 ')).toBe('OR-10401');
    expect(parseNumber('#ORD-10401')).toBe('OR-10401');
    expect(parseNumber('ZZ-10401')).toBeNull();
    expect(parseNumber('OR-12')).toBeNull();
    expect(parseNumber('or-١٠٤٠١')).toBe('OR-10401');
    expect(parseNumber('OR-010401')).toBe('OR-10401');
    expect(parseNumber('hello')).toBeNull();
  });
  it('opens the right page', () => {
    expect(pageOfNumber('RT-1001')).toBe('/returns?q=RT-1001');
    expect(pageOfNumber('OR-1001')).toBe('/orders?q=OR-1001');
    expect(pageOfNumber('EM-1001')).toBeNull();
  });
  it('matches typed text', () => {
    expect(numberMatches('OR-10401', 'or-104')).toBe(true);
    expect(numberMatches(undefined, 'or')).toBe(false);
  });
});

describe('carrier billing', () => {
  const prepaid: ShippingBilling = { mode: 'prepaid', balance: 100, lowBalanceAt: 150 };
  const invoice: ShippingBilling = { mode: 'invoice', owed: 300 };

  it('flags low balance and deposit shortfall', () => {
    expect(isLowBalance(prepaid)).toBe(true);
    expect(isLowBalance({ ...prepaid, balance: 200 })).toBe(false);
    expect(depositShortfall({ mode: 'deposit', depositAmount: 500, balance: 120 })).toBe(380);
    expect(depositShortfall({ mode: 'deposit', depositAmount: 500, balance: 900 })).toBe(0);
    expect(usesOwed({ mode: 'per_shipment', payTiming: 'at_pickup' })).toBe(false);
    expect(usesOwed({ mode: 'per_shipment', payTiming: 'later' })).toBe(true);
  });
  it('validates each mode', () => {
    expect(Object.keys(validateBilling({ mode: 'per_shipment' }))).toEqual(['payMethod', 'payTiming']);
    expect(validateBilling({ mode: 'deposit' }).depositAmount).toBeTruthy();
    expect(validateBilling({ mode: 'deduct', settlement: 'every_days', settleDays: 61 }).settleDays).toBeTruthy();
    expect(validateBilling({ mode: 'deduct', settlement: 'every_days', settleDays: 7 })).toEqual({});
  });
  it('applies account actions like the API', () => {
    expect(applyAccountAction(prepaid, { kind: 'topup', amount: 50 })).toMatchObject({ change: 50, after: 150 });
    expect(applyAccountAction(invoice, { kind: 'payment', amount: 100 })).toMatchObject({ change: 100, after: 200 });
    expect(typeof applyAccountAction(invoice, { kind: 'payment', amount: 301 })).toBe('string');
    expect(typeof applyAccountAction(invoice, { kind: 'payment', amount: 0 })).toBe('string');
    expect(typeof applyAccountAction(invoice, { kind: 'topup', amount: 10 })).toBe('string');
    expect(typeof applyAccountAction(invoice, { kind: 'adjust', amount: 10 })).toBe('string');
    expect(typeof applyAccountAction(invoice, { kind: 'adjust', amount: -1, note: 'x' })).toBe('string');
    expect(applyAccountAction(prepaid, { kind: 'adjust', amount: 40, note: 'جرد' })).toMatchObject({ change: -60, after: 40 });
    expect(typeof applyAccountAction(prepaid, { kind: 'adjust', amount: Number.NaN, note: 'جرد' })).toBe('string');
    expect(typeof applyAccountAction(prepaid, { kind: 'topup', amount: Number.POSITIVE_INFINITY })).toBe('string');
  });
});

describe('shipping coverage', () => {
  const app = (id: string, number: string, rates: Record<string, { ships: boolean; price: number | null }>, enabled = true) =>
    ({ id, number, name: id, kind: 'shipping', installed: true, enabled, settings: { rates } }) as unknown as Integration;
  const a = app('a', 'SH-1', { Cairo: { ships: true, price: 50 }, Giza: { ships: true, price: null } });
  const b = app('b', 'SH-2', { Cairo: { ships: true, price: 60 }, Alex: { ships: true, price: 70 } });
  const off = app('c', 'SH-0', { Alex: { ships: true, price: 10 } }, false);

  it('serves only with a price and when enabled', () => {
    expect(servesGovernorate(a, 'Cairo')).toBe(true);
    expect(servesGovernorate(a, 'Giza')).toBe(false);
    expect(servesGovernorate(off, 'Alex')).toBe(false);
  });
  it('older number wins an overlap', () => {
    expect(servingMethodId([b, a, off], 'Cairo')).toBe('a');
    expect(servingMethodId([b, a, off], 'Alex')).toBe('b');
    expect(overlaps([a, b, off])).toEqual([{ governorate: 'Cairo', methods: ['a', 'b'] }]);
  });
  it('asks only the newer method to stop an overlap', () => {
    expect(servedElsewhere([a, b], 'a')).toEqual({ Alex: 'b' });
    expect(servedElsewhere([a, b], 'b')).toEqual({ Cairo: 'a' });
  });
});

describe('prepay rules', () => {
  const base = prepayFromSettings();
  it('defaults are valid', () => expect(validatePrepay(base)).toEqual({}));
  it('refuses bad values', () => {
    expect(validatePrepay({ ...base, depositRule: 'percent', depositPercent: 100 }).depositValue).toBeTruthy();
    expect(validatePrepay({ ...base, depositRule: 'fixed', depositValue: 0 }).depositValue).toBeTruthy();
    expect(validatePrepay({ ...base, mode: 'full', depositRule: 'fixed', depositValue: 0 })).toEqual({});
    expect(validatePrepay({ ...base, timeoutMinutes: 0 }).timeoutMinutes).toBeTruthy();
    expect(validatePrepay({ ...base, timeoutMinutes: 61 }).timeoutMinutes).toBeTruthy();
    expect(validatePrepay({ ...base, timeoutMinutes: 60 })).toEqual({});
    expect(validatePrepay({ ...base, reminderMinutes: 0 }).reminderMinutes).toBeTruthy();
    expect(validatePrepay({ ...base, reminderMinutes: 120 })).toEqual({});
    expect(validatePrepay({ ...base, depositMinOrder: -1 }).depositMinOrder).toBeTruthy();
  });
  it('summary says the rule and the extras', () => {
    const lines = prepaySummary({ ...base, mode: 'full' }, { discount: 5, maxOrderValue: 1000 });
    expect(lines[0]).toContain('كاملة');
    expect(lines.some((l) => l.includes('5%'))).toBe(true);
    expect(lines).toHaveLength(4);
  });
});
