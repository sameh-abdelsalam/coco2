import React from 'react';
import { Lightbulb } from 'lucide-react';
import { CART_STEPS, cartValue, type AbandonedCart } from '@/lib/abandoned-carts-store';
import { formatMoney as money } from '@/lib/money';
import { sourceLabel } from './carts-config';

interface Row {
  key: string;
  carts: number;
  recovered: number;
  value: number;
}

/** Groups carts by a key: how many, how many came back, their value; the biggest first. */
function groupBy(carts: AbandonedCart[], keys: (c: AbandonedCart) => string[]): Row[] {
  const map = new Map<string, Row>();
  for (const c of carts) {
    for (const key of keys(c)) {
      const r = map.get(key) ?? { key, carts: 0, recovered: 0, value: 0 };
      r.carts += 1;
      if (c.status !== 'abandoned') r.recovered += 1;
      r.value += cartValue(c);
      map.set(key, r);
    }
  }
  return [...map.values()].sort((a, b) => b.carts - a.carts).slice(0, 5);
}

const Breakdown: React.FC<{ title: string; hint: string; rows: Row[] }> = ({ title, hint, rows }) => (
  <div className="rounded-container border border-[#C8C8C8] p-3 space-y-2">
    <div>
      <h3 className="text-xs font-bold text-[#333333]">{title}</h3>
      <p className="text-[11px] text-[#737373]">{hint}</p>
    </div>
    {rows.length === 0 ? (
      <p className="text-xs text-[#737373]">لا توجد بيانات في هذه الفترة.</p>
    ) : (
      <ul className="text-xs">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center justify-between gap-2 py-1.5 border-b border-[#0F9D58]/15 last:border-b-0">
            <span className="font-bold text-[#333333] truncate">{r.key}</span>
            <span className="text-[#555555] whitespace-nowrap">
              {r.carts} سلة، عاد {r.recovered}، {money(r.value)}
            </span>
          </li>
        ))}
      </ul>
    )}
  </div>
);

/**
 * Why customers leave, from the carts of the chosen period: the checkout step they stopped at,
 * the products left most, the ad source and the governorate. Tells the merchant where the real
 * problem is (price, shipping, a product, a campaign).
 */
export const CartsInsights: React.FC<{ carts: AbandonedCart[] }> = ({ carts }) => {
  const byWhatsApp = carts.filter((c) => c.status === 'recovered_whatsapp');
  const recoveredByMessages = byWhatsApp.reduce((s, c) => s + (c.recoveredTotal ? c.recoveredTotal / 100 : cartValue(c)), 0);
  const stopAtShipping = carts.filter((c) => c.step === 'shipping' && c.status === 'abandoned').length;
  return (
    <section className="motion-enter bg-white rounded-surface border border-[#C8C8C8] shadow-xs p-4 sm:p-5 space-y-4">
      <header className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-icon bg-[#EAF7F0] text-[#0F9D58] flex items-center justify-center shrink-0">
          <Lightbulb className="w-4 h-4" />
        </div>
        <div>
          <h2 className="text-sm sm:text-base font-bold text-[#333333]">لماذا يترك العملاء السلة</h2>
          <p className="text-xs text-[#555555] mt-0.5">
            رسائل الاسترجاع أعادت لك في هذه الفترة <span className="font-bold text-[#0B5E3B]">{money(recoveredByMessages)}</span> من{' '}
            {byWhatsApp.length} طلب.
            {stopAtShipping > 0 && ` توقف ${stopAtShipping} عميل عند خطوة الشحن: راجع أسعار الشحن للمحافظات الأكثر تركًا.`}
          </p>
        </div>
      </header>
      <div className="motion-stagger grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        <Breakdown title="أين توقف العميل" hint="الخطوة الأخيرة قبل الخروج." rows={groupBy(carts, (c) => [c.step ? CART_STEPS[c.step] : 'غير معروف'])} />
        <Breakdown title="أكثر المنتجات تركًا" hint="قد يكون السعر أو الصور أو الوصف." rows={groupBy(carts, (c) => [...new Set(c.items.map((i) => i.name))])} />
        <Breakdown title="حسب مصدر الزيارة" hint="إعلانات تجلب زوارًا لا يكملون الشراء." rows={groupBy(carts, (c) => [c.attribution?.campaign ? `${sourceLabel(c)}: ${c.attribution.campaign}` : sourceLabel(c)])} />
        <Breakdown title="حسب المحافظة" hint="محافظات يرى عملاؤها الشحن ثم يخرجون." rows={groupBy(carts.filter((c) => c.governorate), (c) => [c.governorate!])} />
      </div>
    </section>
  );
};
