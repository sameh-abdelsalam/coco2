import { describe, expect, it } from 'vitest';
import { formatMoney } from '@/lib/money';
import { isEgyptMobile, normalizePhone, whatsappLink } from '@/lib/phone';

describe('formatMoney', () => {
  it('shows whole pounds with a thousands comma', () => expect(formatMoney(1250)).toBe('1,250 ج.م'));
  it('keeps at most two decimals', () => expect(formatMoney(350.456)).toBe('350.46 ج.م'));
  it('never shows -0', () => expect(formatMoney(-0.001)).toBe('0 ج.م'));
  it('never shows Infinity or NaN', () => {
    expect(formatMoney(Number.POSITIVE_INFINITY)).toBe('0 ج.م');
    expect(formatMoney(Number.NaN)).toBe('0 ج.م');
  });
});

describe('phones', () => {
  it('accepts Egyptian mobiles only', () => {
    expect(isEgyptMobile('01012345678')).toBe(true);
    expect(isEgyptMobile('٠١٥١٢٣٤٥٦٧٨')).toBe(true);
    expect(isEgyptMobile('+201012345678')).toBe(true);
    expect(isEgyptMobile('00201012345678')).toBe(true);
    expect(isEgyptMobile('1012345678')).toBe(true);
    expect(isEgyptMobile('01312345678')).toBe(false);
    expect(isEgyptMobile('0101234567')).toBe(false);
  });
  it('drops the country prefix', () => {
    expect(normalizePhone('+201012345678')).toBe('01012345678');
    expect(normalizePhone('00201012345678')).toBe('01012345678');
    expect(normalizePhone('002001012345678')).toBe('01012345678');
    expect(normalizePhone('1012345678')).toBe('01012345678');
  });
  it('builds an international WhatsApp link', () => expect(whatsappLink('01012345678', 'a b')).toBe('https://wa.me/201012345678?text=a%20b'));
});
