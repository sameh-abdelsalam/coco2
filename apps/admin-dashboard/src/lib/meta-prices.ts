/**
 * Meta's WhatsApp prices for numbers in Egypt, per delivered message, in US dollars as Meta lists
 * them (owner 2026-12-06: dollars here, not pounds). Meta changes them every few months: update
 * this one place and its date. Official list: https://developers.facebook.com/docs/whatsapp/pricing
 */
export const META_PRICES_DATE = '2026-12-06';
export const META_PRICES_URL = 'https://developers.facebook.com/docs/whatsapp/pricing';

export const META_PRICES: { title: string; price: string; hint: string }[] = [
  { title: 'رسالة خدمة', price: '$0.0036', hint: 'تأكيد الطلب والتذكير وحالة الشحن. مجانية إذا راسل العميل المتجر خلال آخر 24 ساعة.' },
  { title: 'رسالة تسويق', price: '$0.0644', hint: 'العروض والخصومات وتذكير السلة المتروكة.' },
  { title: 'رد داخل المحادثة', price: '$0.0036', hint: 'أول 1000 رد في الشهر لكل رقم مجانًا، ثم بسعر رسالة الخدمة.' },
];
