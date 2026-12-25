import { describe, expect, it } from 'vitest';
import { countWords } from '../count-words';

describe('countWords', () => {
  it('writes a counted word the way it is said', () => {
    expect([0, 1, 2, 6, 11, 24, 100, 103].map((n) => countWords(n, 'order'))).toEqual(['0 طلب', 'طلب واحد', 'طلبان', '6 طلبات', '11 طلبًا', '24 طلبًا', '100 طلب', '103 طلبات']);
    expect(countWords(2, 'hour', true)).toBe('ساعتين');
    expect(countWords(48, 'hour')).toBe('48 ساعة');
    expect(countWords(0.5, 'hour')).toBe('0.5 ساعة');
  });
});
