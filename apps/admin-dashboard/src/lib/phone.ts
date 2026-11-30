/** Digits only, so spaces, dashes and Arabic-Indic digits typed by the user do not break checks. */
export const phoneDigits = (v: string): string =>
  v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g, '');

/** One form for matching Egyptian mobiles: English digits only, without the +20 / 0020 prefix. */
export const normalizePhone = (phone: string) => {
  const digits = phoneDigits(phone);
  if (digits.startsWith("0020")) return "0" + digits.slice(4);
  if (digits.startsWith("20") && digits.length === 12) return "0" + digits.slice(2);
  return digits;
};

/** Egyptian mobile: 11 digits starting with 010, 011, 012 or 015. */
export const isEgyptMobile = (v: string): boolean => /^01[0125]\d{8}$/.test(phoneDigits(v));

/** The one error text for a wrong phone number anywhere in the system (two lines). */
export const PHONE_ERROR = 'رقم الهاتف غير صحيح.\nرقم الهاتف المصري 11 رقمًا ويبدأ بأحد الأرقام 010 أو 011 أو 012 أو 015.';

/** A `tel:` link for a call button. */
export const telLink = (phone: string): string => `tel:${phone.replace(/[^\d+]/g, '')}`;

/** A WhatsApp chat link (wa.me) in international format, with an optional ready message. */
export const whatsappLink = (phone: string, text?: string): string => {
  const d = phone.replace(/\D/g, '');
  const intl = d.startsWith('0') && d.length === 11 ? '2' + d : d;
  return `https://wa.me/${intl}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
};
