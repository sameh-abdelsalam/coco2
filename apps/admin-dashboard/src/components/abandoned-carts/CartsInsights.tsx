import { countWords } from '@/lib/count-words';
import React from 'react';
import { Card } from '@/components/ui/card';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { Lightbulb } from 'lucide-react';
import { CART_STEPS, type CartCount, type CartStats } from '@/lib/abandoned-carts-store';
import { formatMoney as money } from '@/lib/money';
import { SOURCE_LABELS } from './carts-config';

type Row = CartCount;

/** The five biggest rows, with readable names. */
const top = (rows: CartCount[] | undefined, label: (key: string) => string = (k) => k) => {
  // Rows that read the same after labelling (several unknown steps) merge into one line.
  const merged = new Map<string, Row>();
  for (const r of rows ?? []) {
    if (r.key === '-') continue;
    const key = label(r.key);
    const prev = merged.get(key);
    merged.set(key, prev ? { key, carts: prev.carts + r.carts, recovered: prev.recovered + r.recovered, value: prev.value + r.value } : { ...r, key });
  }
  return [...merged.values()].sort((a, b) => b.carts - a.carts).slice(0, 5);
};

const Breakdown: React.FC<{ title: string; hint: string; rows: Row[] }> = ({ title, hint, rows }) => (
  <div className="rounded-container border border-[var(--c-line)] p-3 space-y-2">
    <div>
      <h3 className="text-xs font-bold text-[var(--c-text)]">{title}</h3>
      <p className="text-[11px] text-[var(--c-muted)]">{hint}</p>
    </div>
    {rows.length === 0 ? (
      <p className="text-xs text-[var(--c-muted)]">لا توجد بيانات في هذه الفترة.</p>
    ) : (
      <ul className="text-xs">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center justify-between gap-2 py-1.5 border-b border-[var(--c-brand)]/15 last:border-b-0">
            <span className="font-bold text-[var(--c-text)] truncate">{r.key}</span>
            <span className="text-[var(--c-text-2)] whitespace-nowrap">
              {countWords(r.carts, 'cart')}، عاد {r.recovered}، {money(r.value)}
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
export const CartsInsights: React.FC<{ stats: CartStats | null; failed?: boolean }> = ({ stats, failed }) => {
  const recoveredByMessages = stats?.recoveredByMessages ?? 0;
  const byWhatsApp = stats?.recoveredWhatsapp ?? 0;
  const stopAtShipping = stats?.stopAtShipping ?? 0;
  if (!stats)
    return (
      <Card icon={Lightbulb} title="لماذا يترك العملاء السلة" description="أين يتوقف العملاء قبل إتمام الطلب، وما أكثر المنتجات والمحافظات والمصادر تركًا.">
        <div className="flex justify-center py-6">{failed ? <p className="text-xs text-rose-700">تعذّر تحميل التقرير. أعد فتح الصفحة للمحاولة مرة أخرى.</p> : <DotsSpinner />}</div>
      </Card>
    );
  return (
    <Card icon={Lightbulb} title="لماذا يترك العملاء السلة" description="أين يتوقف العملاء قبل إتمام الطلب، وما أكثر المنتجات والمحافظات والمصادر تركًا.">
      {/* The period's own numbers: they change with the data, so they sit in the body, not in the head. */}
      <p className="text-xs text-[var(--c-text-2)] leading-relaxed">
        رسائل الاسترجاع أعادت لك في هذه الفترة <span className="font-bold text-[var(--c-brand)]">{money(recoveredByMessages)}</span> من {countWords(byWhatsApp, 'order')}.
        {stopAtShipping > 0 && ` توقف ${countWords(stopAtShipping, 'customer')} عند خطوة الشحن: راجع أسعار الشحن للمحافظات الأكثر تركًا.`}
      </p>
      <div className="motion-stagger grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        <Breakdown title="أين توقف العميل" hint="الخطوة الأخيرة قبل الخروج." rows={top(stats?.bySteps, (k) => CART_STEPS[k as keyof typeof CART_STEPS] ?? 'غير معروف')} />
        <Breakdown title="أكثر المنتجات تركًا" hint="قد يكون السعر أو الصور أو الوصف." rows={top(stats?.byProducts)} />
        <Breakdown title="حسب مصدر الزيارة" hint="إعلانات تجلب زوارًا لا يكملون الشراء." rows={top(stats?.bySources, (k) => SOURCE_LABELS[k] ?? k)} />
        <Breakdown title="حسب المحافظة" hint="محافظات يرى عملاؤها الشحن ثم يخرجون." rows={top(stats?.byGovernorates)} />
      </div>
    </Card>
  );
};
