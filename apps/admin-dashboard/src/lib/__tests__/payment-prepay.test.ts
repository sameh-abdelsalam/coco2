import { describe, expect, it } from 'vitest';
import { validateAccounts, validateAmounts } from '@/lib/payment-prepay';

describe('payment method checks', () => {
  it('accepts distinct accounts and refuses the same one twice', () => {
    expect(validateAccounts(['01012345678', '01112345678', ''])).toEqual({});
    expect(validateAccounts(['01012345678', ' 01012345678 '])['account-1']).toContain('مكرر');
  });

  it('accepts empty amounts and refuses zero, negative or a discount over 100%', () => {
    expect(validateAmounts({ extraFee: '', maxOrderValue: '', prepaidDiscount: '' })).toEqual({});
    expect(validateAmounts({ extraFee: '5', maxOrderValue: '2000', prepaidDiscount: '100' })).toEqual({});
    expect(validateAmounts({ extraFee: '0' }).extraFee).toBeTruthy();
    expect(validateAmounts({ maxOrderValue: '-100' }).maxOrderValue).toBeTruthy();
    expect(validateAmounts({ prepaidDiscount: '101' }).prepaidDiscount).toBeTruthy();
  });
});
