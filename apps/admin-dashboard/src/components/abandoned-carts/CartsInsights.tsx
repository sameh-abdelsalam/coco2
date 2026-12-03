import React from 'react';
import { Lightbulb } from 'lucide-react';
import { CART_STEPS, type CartCount, type CartStats } from '@/lib/abandoned-carts-store';
import { formatMoney as money } from '@/lib/money';
import { SOURCE_LABELS } from './carts-config';

type Row = CartCount;

/** The five biggest rows, with readable names. */
const top = (rows: CartCount[] | undefined, label: (key: string) => string = (k) => k) =>
  [...(rows ?? [])]
    .filter((r) => r.key !== '-')
    .sort((a, b) => b.carts - a.carts)
    .slice(0, 5)
    .map((r) => ({ ...r, key: label(r.key) }));

const Breakdown: React.FC<{ title: string; hint: string; rows: Row[] }> = ({ title, hint, rows }) => (
  <div className="rounded-container border border-[#D4D4D4] p-3 space-y-2">
    <div>
      <h3 className="text-xs font-bold text-[#000000]">{title}</h3>
      <p className="text-[11px] text-[#000000]">{hint}</p>
    </div>
    {rows.length === 0 ? (
      <p className="text-xs text-[#000000]">لا توجد بيانات في هذه الفترة.</p>
    ) : (
      <ul className="text-xs">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center justify-between gap-2 py-1.5 border-b border-[#D4D4D4] last:border-b-0">
            <span className="font-bold text-[#000000] truncate">{r.key}</span>
            <span className="text-[#000000] whitespace-nowrap">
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
export const CartsInsights: React.FC<{ stats: CartStats | null }> = ({ stats }) => {
  const recoveredByMessages = stats?.recoveredByMessages ?? 0;
  const byWhatsApp = stats?.recoveredWhatsapp ?? 0;
  const stopAtShipping = stats?.stopAtShipping ?? 0;
  return (
    <section className="motion-enter bg-white rounded-surface border border-[#D4D4D4] shadow-xs p-4 sm:p-5 space-y-4">
      <header className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-icon bg-[#000000] text-[#1ED760] flex items-center justify-center shrink-0">
          <Lightbulb className="w-4 h-4" />
        </div>
        <div>
          <h2 className="text-sm sm:text-base font-bold text-[#000000]">لماذا يترك العملاء السلة</h2>
          <p className="text-xs text-[#000000] mt-0.5">
            رسائل الاسترجاع أعادت لك في هذه الفترة <span className="font-bold text-[#000000]">{money(recoveredByMessages)}</span> من {byWhatsApp} طلب.
            {stopAtShipping > 0 && ` توقف ${stopAtShipping} عميل عند خطوة الشحن: راجع أسعار الشحن للمحافظات الأكثر تركًا.`}
          </p>
        </div>
      </header>
      <div className="motion-stagger grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        <Breakdown title="أين توقف العميل" hint="الخطوة الأخيرة قبل الخروج." rows={top(stats?.bySteps, (k) => CART_STEPS[k as keyof typeof CART_STEPS] ?? 'غير معروف')} />
        <Breakdown title="أكثر المنتجات تركًا" hint="قد يكون السعر أو الصور أو الوصف." rows={top(stats?.byProducts)} />
        <Breakdown title="حسب مصدر الزيارة" hint="إعلانات تجلب زوارًا لا يكملون الشراء." rows={top(stats?.bySources, (k) => SOURCE_LABELS[k] ?? k)} />
        <Breakdown title="حسب المحافظة" hint="محافظات يرى عملاؤها الشحن ثم يخرجون." rows={top(stats?.byGovernorates)} />
      </div>
    </section>
  );
};
