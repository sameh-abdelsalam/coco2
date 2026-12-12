import { describe, expect, it } from 'vitest';
import { refundAmount } from '../StoreDetailsPanel';

describe('refundAmount', () => {
  it('accepts whole pounds within what is left', () => {
    expect(refundAmount('500', 1000)).toBe(500);
    expect(refundAmount('1000', 1000)).toBe(1000);
  });
  it('never rounds a fraction or accepts out-of-range amounts', () => {
    expect(refundAmount('10.6', 1000)).toBeNull();
    expect(refundAmount('0', 1000)).toBeNull();
    expect(refundAmount('1001', 1000)).toBeNull();
    expect(refundAmount('', 1000)).toBeNull();
  });
});
