import { DetailsTable } from '@/components/data-table';
import { formatMoney } from '@/lib/money';
import { atTheDoor, moneySummary } from '@/lib/order-flow/ledger';
import { pricingLines } from '@/lib/order-flow/pricing-lines';
import type { FullOrder } from '@/types';

/**
 * How the order's total was made, line by line (owner, 2026-12-01: every amount on the order's
 * page), then what is paid before and on delivery. Orders saved before 2026-12-02 keep only the
 * total, shipping, code discount and carried amount; what is left is shown as one line.
 */
export function OrderPricingPanel({ order: o }: { order: FullOrder }) {
  const lines = pricingLines(o);

  const m = moneySummary(o);
  const rows = lines.map((l) => [
    l.label,
    <span className={l.sign === '-' ? 'text-rose-700' : 'text-[var(--c-text)]'} dir="ltr">
      {l.sign === '-' ? '- ' : ''}
      {formatMoney(l.amount)}
    </span>,
    <span className="text-[var(--c-text-2)]">{l.note || '-'}</span>,
  ]);
  rows.push([
    <span className="text-[var(--c-brand)]">إجمالي الطلب</span>,
    <span className="text-[var(--c-brand)]">{formatMoney(o.total)}</span>,
    <span className="text-[var(--c-text-2)]">-</span>,
  ]);
  if (m.prepaidRequired)
    rows.push([
      o.ledger?.some((e) => e.kind === 'credit') ? 'رصيد من القطع المرتجعة' : 'يُدفع مقدمًا بالتحويل',
      formatMoney(m.prepaidRequired),
      <span className="text-[var(--c-text-2)]">{o.paymentChannel || '-'}</span>,
    ]);
  const door = atTheDoor(o);
  if (door !== null) rows.push(['يُحصَّل عند الاستلام', formatMoney(door), <span className="text-[var(--c-text-2)]">{o.carrierLabel || '-'}</span>]);

  return <DetailsTable headers={['البند', 'المبلغ', 'تفاصيل']} rows={rows} />;
}
