/** Digits only, so spaces, dashes and Arabic-Indic digits typed by the user do not break checks. */
export const phoneDigits = (v: string): string =>
  v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g, '');

/** Egyptian mobile: 11 digits starting with 010, 011, 012 or 015. */
export const isEgyptMobile = (v: string): boolean => /^01[0125]\d{8}$/.test(phoneDigits(v));

/** The one error text for a wrong phone number anywhere in the system (two lines). */
export const PHONE_ERROR = 'رقم الهاتف غير صحيح.\nرقم الهاتف المصري 11 رقمًا ويبدأ بأحد الأرقام 010 أو 011 أو 012 أو 015.';
