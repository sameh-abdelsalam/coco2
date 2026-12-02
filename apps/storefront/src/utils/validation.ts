/**
 * Validates the customer's Egyptian mobile number: 11 digits starting with 010, 011, 012 or 015.
 * Spaces, dashes and Arabic-Indic digits a customer types are converted first, exactly as the
 * server does (customers.NormalizePhone), so the same numbers pass here and there.
 */
const EGYPT_MOBILE = /^01[0125]\d{8}$/;

const phoneDigits = (v: string) =>
  v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g, '');

export function validateEgyptianPhone(phone: string): { isValid: boolean; errorMessage?: string } {
  if (!EGYPT_MOBILE.test(phoneDigits(phone))) {
    return { isValid: false, errorMessage: 'رقم الهاتف غير صحيح' };
  }
  return { isValid: true };
}
