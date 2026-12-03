import { describe, expect, it } from 'vitest';
import { formatEGP } from '../koko/money';
import { latinDigits } from '../utils/latin-digits';
import { stretchText, stretchWord } from '../utils/tatweel';
import { validateEgyptianPhone } from '../utils/validation';

describe('store money', () => {
  it('formats pounds with a comma and at most two decimals', () => {
    expect(formatEGP(1450)).toBe('1,450 ج.م');
    expect(formatEGP(99.999)).toBe('100 ج.م');
    expect(formatEGP(12.5)).toBe('12.5 ج.م');
  });
});

describe('what the customer types', () => {
  it('turns Arabic and Persian digits into English ones', () => {
    expect(latinDigits('٠١٠١٢٣٤٥٦٧٨')).toBe('01012345678');
    expect(latinDigits('۰۱۵۹')).toBe('0159');
    expect(latinDigits('abc 12')).toBe('abc 12');
  });
  it('accepts only Egyptian mobiles, the same rule as the server', () => {
    for (const ok of ['01012345678', '011 1234 5678', '012-1234-5678', '٠١٥١٢٣٤٥٦٧٨']) expect(validateEgyptianPhone(ok).isValid).toBe(true);
    for (const bad of ['', '01312345678', '0101234567', '010123456789', '+201012345678']) expect(validateEgyptianPhone(bad).isValid).toBe(false);
  });
});

describe('tatweel rule', () => {
  it('stretches each word once near its end', () => {
    expect(stretchText('تسجيل الدخول')).toBe('تسجيـل الدخـول');
    expect(stretchWord('كوكو')).toBe('كوكـو');
  });
  it('never touches short words, diacritics or words already stretched', () => {
    expect(stretchWord('في')).toBe('في');
    expect(stretchWord('مُحمد')).toBe('مُحمد');
    expect(stretchWord('كوكـو')).toBe('كوكـو');
  });
});
