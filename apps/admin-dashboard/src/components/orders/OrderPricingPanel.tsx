import { DetailsTable } from '@/components/data-table';
import { formatMoney } from '@/lib/money';
import { moneySummary } from '@/lib/order-flow/ledger';
import type { FullOrder } from '@/types';

type Line = { label: string; amount: number; sign?: '-' | '+'; note?: string };

/**
 * How the order's total was made, line by line (owner, 2026-12-01: every amount on the order's
 * page), then what is paid before and on delivery. Orders saved before 2026-12-02 keep only the
 * total, shipping, code discount and carried amount; what is left is shown as one line.
 */
export function OrderPricingPanel({ order: o }: { order: FullOrder }) {
  const products = (o.items ?? []).reduce((s, it) => s + it.unitPrice * it.quantity, 0);
  const p = o.pricing;
  const lines: Line[] = [{ label: 'قيمة المنتجات', amount: p?.products ?? products, note: `${o.itemsCount} قطعة` }];
  const code = p?.codeDiscount ?? o.codeDiscount ?? 0;
  if (code) lines.push({ label: 'خصم الكود', amount: code, sign: '-', note: o.discountCode });
  if (p?.prepaidDiscount) lines.push({ label: 'خصم التحويل الكامل', amount: p.prepaidDiscount, sign: '-' });
  const shipping = p?.shipping ?? o.shippingFee ?? 0;
  lines.push({ label: 'الشحن', amount: shipping, sign: '+', note: p?.freeShipping ? 'شحن مجاني' : o.customerArea || o.customerGovernorate });
  if (p?.codFee) lines.push({ label: 'رسوم الدفع عند الاستلام', amount: p.codFee, sign: '+' });
  if (p?.extraFee) lines.push({ label: 'رسوم طريقة الدفع', amount: p.extraFee, sign: '+', note: o.paymentChannel });
  const carried = p?.carried ?? o.previousDue ?? 0;
  if (carried) lines.push({ label: 'مستحق من مرتجع سابق', amount: carried, sign: '+' });
  if (!p) {
    // An older order: what the stored amounts do not explain (fees or a transfer discount).
    const rest = Math.round((o.total - (products - code + shipping + carried)) * 100) / 100;
    if (rest) lines.push({ label: rest > 0 ? 'رسوم أخرى' : 'خصومات أخرى', amount: Math.abs(rest), sign: rest > 0 ? '+' : '-' });
  }

  const m = moneySummary(o);
  const rows = lines.map((l) => [
    l.label,
    <span className={l.sign === '-' ? 'text-[#252943]' : 'text-[#252943]'} dir="ltr">
      {l.sign === '-' ? '- ' : ''}
      {formatMoney(l.amount)}
    </span>,
    <span className="text-[#252943]">{l.note || '-'}</span>,
  ]);
  rows.push([<span className="text-[#252943]">إجمالي الطلب</span>, <span className="text-[#252943]">{formatMoney(o.total)}</span>, <span className="text-[#252943]">-</span>]);
  if (m.prepaidRequired) rows.push(['يُدفع مقدمًا بالتحويل', formatMoney(m.prepaidRequired), <span className="text-[#252943]">{o.paymentChannel || '-'}</span>]);
  rows.push(['يُحصَّل عند الاستلام', formatMoney(Math.max(o.total - m.prepaidRequired, 0)), <span className="text-[#252943]">{o.carrierLabel || '-'}</span>]);

  return <DetailsTable headers={['البند', 'المبلغ', 'تفاصيل']} rows={rows} />;
}
