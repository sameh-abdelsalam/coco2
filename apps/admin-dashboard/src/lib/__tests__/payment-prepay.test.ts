import { describe, expect, it } from 'vitest';
import { optionDraft, optionOf, prepayExample, prepayFromSettings, validateAccounts, validateAmounts, validateDeposit, validateOption } from '@/lib/payment-prepay';

describe('payment method checks', () => {
  it('accepts distinct accounts and refuses the same one twice', () => {
    expect(validateAccounts(['01012345678', '01112345678', ''])).toEqual({});
    expect(validateAccounts(['01012345678', ' 01012345678 '])['account-1']).toContain('مكرر');
  });

  it('accepts empty amounts and refuses zero or negative', () => {
    expect(validateAmounts({ extraFee: '', maxOrderValue: '', partMinOrder: '' })).toEqual({});
    expect(validateAmounts({ extraFee: '5', maxOrderValue: '2000', partMinOrder: '100' })).toEqual({});
    expect(validateAmounts({ extraFee: '0' }).extraFee).toBeTruthy();
    expect(validateAmounts({ maxOrderValue: '-100' }).maxOrderValue).toBeTruthy();
    expect(validateAmounts({ partMinOrder: '0' }).partMinOrder).toBeTruthy();
  });

  it('sends only the reward chosen, and refuses a discount over 100%', () => {
    const d = optionDraft({ on: true, discountPercent: 10 });
    expect(optionOf({ ...d, reward: 'shipping' })).toEqual({ on: true, discountPercent: undefined, discountAmount: undefined, freeShipping: true });
    expect(optionOf({ ...d, by: 'amount', amount: '25' })).toMatchObject({ discountPercent: undefined, discountAmount: 25 });
    expect(validateOption('full', d)).toEqual({});
    expect(validateOption('full', { ...d, percent: '101' }).fullDiscount).toBeTruthy();
    expect(validateOption('full', { ...d, reward: 'none', percent: '101' })).toEqual({});
    expect(validateDeposit(true, 'percent', '', '100').depositValue).toBeTruthy();
  });

  it('shows what each choice asks now and on delivery', () => {
    const p = prepayFromSettings({
      ...prepayFromSettings(),
      full: { on: true, discountPercent: 10 },
      shipping: { on: true },
      deposit: { on: true, freeShipping: true },
      depositRule: 'percent',
      depositPercent: 20,
    });
    expect(prepayExample(p, 500, 50).map((x) => [x.plan, x.now, x.later])).toEqual([
      ['full', 500, 0],
      ['shipping', 50, 500],
      ['deposit', 100, 400],
    ]);
    expect(prepayExample({ ...p, partMinOrder: 600 }, 500, 50).map((x) => x.plan)).toEqual(['full']);
  });
});
