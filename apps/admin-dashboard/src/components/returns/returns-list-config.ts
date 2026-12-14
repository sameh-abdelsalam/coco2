import { TABLE_PAGE_SIZE } from '@/components/data-table';
import type { CsvColumn } from '@/components/data-table';
import { MONEY_STATUSES, RETURN_STATUSES, RETURN_TYPES, customerBalance, type MoneyStatus, type ReturnCase, type ReturnStatus, type ReturnType } from '@/lib/returns-store';
import { formatMoney } from '@/lib/money';

export const PAGE_SIZE = TABLE_PAGE_SIZE;
/** Amounts are shown without a sign; the label says who owes whom. */
export const money = (n: number) => formatMoney(Math.abs(n));
export const typeLabel = (t: ReturnType) => RETURN_TYPES.find((x) => x.id === t)?.label ?? 'حالة غير معروفة';
export const statusOf = (id: ReturnStatus) =>
  RETURN_STATUSES.find((s) => s.id === id) ?? { id, label: 'حالة غير معروفة', color: 'text-[var(--c-text-2)]', solid: 'bg-[var(--c-line-strong)]' };
export const moneyOf = (id: MoneyStatus) =>
  MONEY_STATUSES.find((s) => s.id === id) ?? { id, label: 'حالة غير معروفة', color: 'text-[var(--c-text-2)]', solid: 'bg-[var(--c-line-strong)]' };
export const dateLabel = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('ar-EG-u-nu-latn', { day: '2-digit', month: '2-digit' });

/** Who owes whom, as a short label. */
export const balanceLabel = (c: ReturnCase) => {
  const b = customerBalance(c);
  return b > 0 ? `للعميل ${money(b)}` : b < 0 ? `على العميل ${money(b)}` : 'لا شيء';
};

/** The accordion panels of a case row. */
export type ReturnPanel = 'items' | 'shipping' | 'money' | 'status';

export type ReturnFilters = { tab: string; type: string; money: string; fault: string; search: string };

/**
 * The server query of one page of the returns list: the server filters, searches (case or order
 * number, customer, phone), counts the tabs and sums the filtered cases.
 */
export function returnsListQuery(f: ReturnFilters, page: number, limit = PAGE_SIZE): string {
  const q = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (f.tab !== 'all') q.set('tab', f.tab);
  if (f.type !== 'all') q.set('type', f.type);
  if (f.money !== 'all') q.set('money', f.money);
  if (f.fault !== 'all') q.set('fault', f.fault);
  if (f.search.trim()) q.set('search', f.search.trim());
  return q.toString();
}

export const RETURN_CSV_COLUMNS: CsvColumn<ReturnCase>[] = [
  { header: 'رقم الحالة', value: (c) => c.number ?? '' },
  { header: 'رقم الطلب', value: (c) => c.orderNumber },
  { header: 'العميل', value: (c) => c.customerName },
  { header: 'النوع', value: (c) => typeLabel(c.type) },
  { header: 'القطع', value: (c) => c.items.map((i) => `${i.name} x${i.quantity}`).join(' | ') },
  { header: 'تكلفة الشحن', value: (c) => c.shippingCost },
  { header: 'على العميل من الشحن', value: (c) => c.customerShare },
  { header: 'مبالغ العميل', value: (c) => balanceLabel(c) },
  { header: 'حالة المبالغ', value: (c) => moneyOf(c.moneyStatus).label },
  { header: 'أين القطع', value: (c) => statusOf(c.status).label },
];
