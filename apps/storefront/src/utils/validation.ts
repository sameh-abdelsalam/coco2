/**
 * Validates the customer's Egyptian mobile number: 11 digits starting with 010, 011, 012 or 015.
 * Spaces, dashes, Arabic-Indic digits, a +20 / 0020 prefix and a dropped leading zero are
 * converted first (normalizeEgyptianPhone); the stored form is what is sent to the server.
 */
import { latinDigits } from './latin-digits';

const EGYPT_MOBILE = /^01[0125]\d{8}$/;

const phoneDigits = (v: string) => latinDigits(v || '').replace(/\D/g, '');

/**
 * A typed Egyptian mobile in its stored form (01xxxxxxxxx): customers write +20, 0020, or drop
 * the leading zero (10xxxxxxxx), and the server only accepts the stored form, so every shape a
 * customer really types is turned into it here instead of being refused.
 */
export function normalizeEgyptianPhone(phone: string): string {
  let d = phoneDigits(phone);
  if (d.startsWith('0020')) d = d.slice(4);
  else if (d.startsWith('20') && d.length === 12) d = d.slice(2);
  if (/^1[0125]\d{8}$/.test(d)) d = `0${d}`;
  return d;
}

export function validateEgyptianPhone(phone: string): { isValid: boolean; errorMessage?: string } {
  if (!EGYPT_MOBILE.test(normalizeEgyptianPhone(phone))) {
    return { isValid: false, errorMessage: 'رقم الهاتف غير صحيح' };
  }
  return { isValid: true };
}

/**
 * The name and address a courier can actually deliver to: a full name is at least two words and
 * an address names a place and a street/building, so one word or one letter never becomes an
 * order the merchant must chase by phone.
 */
export function deliveryDetailErrors(fullName: string, address: string): { name?: string; address?: string } {
  const errors: { name?: string; address?: string } = {};
  if (fullName.trim().split(/\s+/).filter(Boolean).length < 2) errors.name = 'اكتب الاسم بالكامل (الاسم الأول واسم العائلة).';
  const a = address.trim();
  if (a.length < 10 || a.split(/\s+/).filter(Boolean).length < 2) errors.address = 'اكتب العنوان بالتفصيل: المنطقة والشارع ورقم المبنى.';
  return errors;
}

/** An order number as the customer copies it: 10401, #OR-10401 and OR 10401 all mean OR-10401. */
export function normalizeOrderNumber(raw: string): string {
  const v = latinDigits(raw || '')
    .trim()
    .toUpperCase()
    .replace(/^[#\s]+/, '')
    .replace(/[\s_]+/g, '-');
  if (/^\d+$/.test(v)) return `OR-${v}`;
  if (/^OR-?\d+$/.test(v)) return `OR-${v.replace(/^OR-?/, '')}`;
  return v;
}
