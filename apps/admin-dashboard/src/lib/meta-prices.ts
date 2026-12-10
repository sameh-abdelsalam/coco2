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

/** The founder's note at the top of the official WhatsApp pages, in Egyptian colloquial and the first
 * person (owner 2026-12-10, an exception to the UI copy rule). */
export const NO_MARKUP =
  'منعًا للجشع، سعر رسايل واتساب هنا هو سعر Meta الرسمي زي ما هو، من غير ولا قرش زيادة. مبلغ الرسايل بيروح لشركة Meta على طول، مش لينا. إحنا هنا عشان نكبر معاك، مش عشان نكسب من رسايلك.';
export const NO_MARKUP_SIGN = 'مؤسس كوكو أوردرز';
