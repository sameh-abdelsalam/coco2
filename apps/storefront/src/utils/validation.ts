/**
 * Utility for validating Egyptian mobile phone numbers.
 * Must be exactly 11 digits and start with 010, 011, 012, or 015.
 */
export function validateEgyptianPhone(phone: string): { isValid: boolean; errorMessage?: string } {
  if (!phone || typeof phone !== 'string') {
    return { isValid: false, errorMessage: 'رقم الهاتف غير صحيح' };
  }
  const cleanPhone = phone.trim();
  const egPhoneRegex = /^01[0125]\d{8}$/;
  if (!egPhoneRegex.test(cleanPhone)) {
    return { isValid: false, errorMessage: 'رقم الهاتف غير صحيح' };
  }
  return { isValid: true };
}
