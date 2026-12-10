import { api } from '@/lib/api/client';
import { useLastSeen } from '@/lib/last-seen';
import { formatMoney } from '@/lib/money';

/**
 * Meta's price of one WhatsApp message to Egypt, by template category, in dollars as Meta lists
 * them and in pounds at today's rate (`GET /admin/meta/whatsapp/prices`, M1 2026-12-10).
 */
export interface MetaPrice {
  category: 'UTILITY' | 'MARKETING';
  usd: number;
  /** 0 when the dollar rate could not be read yet. */
  egp: number;
}

export interface MetaPrices {
  prices: MetaPrice[];
  pricesDate: string;
  pricesUrl: string;
  rate: number;
  rateDate: string;
}

// Every template tile asks; one read a minute serves them all.
let shared: { at: number; p: Promise<MetaPrices> } | null = null;
const fetchMetaPrices = () => {
  if (!shared || Date.now() - shared.at > 60_000) {
    const p = api<MetaPrices>('GET', '/admin/meta/whatsapp/prices');
    shared = { at: Date.now(), p };
    p.catch(() => (shared = null));
  }
  return shared.p;
};

export const useMetaPrices = () => useLastSeen('meta-prices', fetchMetaPrices).data;

/** The price on two lines (owner 2026-12-10): pounds, then dollars; dollars alone with no rate. */
export const priceLines = (p: MetaPrice) => [...(p.egp ? [`بالجنيه المصري: ${formatMoney(p.egp)}`] : []), `بالدولار الأمريكي: ${p.usd} دولار`];

/** One line on every templates page (owner 2026-12-10). */
export const NO_MARKUP =
  'اطمئن، سعر كل رسالة هنا هو سعر Meta الرسمي كما هو. بعض المنصات تضيف زيادة على سعر الرسالة فوق اشتراكها، أما كوكو أوردرز فلا تضيف أي مبلغ، وتدفع ثمن الرسائل إلى Meta مباشرة من حساب واتساب للأعمال.';

export const PRICE_HINTS: Record<MetaPrice['category'], { title: string; hint: string }> = {
  UTILITY: { title: 'رسالة خدمة', hint: 'تأكيد الطلب والتذكير وحالة الشحن. مجانية إذا راسل العميل المتجر خلال آخر 24 ساعة.' },
  MARKETING: { title: 'رسالة تسويق', hint: 'العروض والخصومات وتذكير السلة المتروكة.' },
};
