import { describe, expect, it } from 'vitest';
import { validateTransferChannel } from '@/lib/payment-prepay';

describe('validateTransferChannel', () => {
  it('accepts distinct accounts and empty extras', () => {
    expect(validateTransferChannel({ accounts: ['01012345678', '01112345678'], extraFee: '', maxOrderValue: '' })).toEqual({});
  });

  it('refuses the same account twice', () => {
    const errs = validateTransferChannel({ accounts: ['01012345678', ' 01012345678 '], extraFee: '', maxOrderValue: '' });
    expect(errs['account-1']).toContain('مكرر');
  });

  it('refuses zero or negative fee and limit', () => {
    expect(validateTransferChannel({ accounts: [], extraFee: '0', maxOrderValue: '' }).extraFee).toBeTruthy();
    expect(validateTransferChannel({ accounts: [], extraFee: '', maxOrderValue: '-100' }).maxOrderValue).toBeTruthy();
    expect(validateTransferChannel({ accounts: [], extraFee: '5', maxOrderValue: '2000' })).toEqual({});
  });
});
