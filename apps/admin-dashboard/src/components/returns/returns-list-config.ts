import { TABLE_PAGE_SIZE } from '@/components/data-table';
import type { CsvColumn } from '@/components/data-table';
import { MONEY_STATUSES, RETURN_STATUSES, RETURN_TYPES, customerBalance, type MoneyStatus, type ReturnCase, type ReturnStatus, type ReturnType } from '@/lib/returns-store';
import { formatMoney } from '@/lib/money';
import { numberMatches } from '@/lib/record-numbers';

export const PAGE_SIZE = TABLE_PAGE_SIZE;
/** Amounts are shown without a sign; the label says who owes whom. */
export const money = (n: number) => formatMoney(Math.abs(n));
export const typeLabel = (t: ReturnType) => RETURN_TYPES.find((x) => x.id === t)!.label;
export const statusOf = (id: ReturnStatus) => RETURN_STATUSES.find((s) => s.id === id)!;
export const moneyOf = (id: MoneyStatus) => MONEY_STATUSES.find((s) => s.id === id)!;
export const dateLabel = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' });

/** Who owes whom, as a short label. */
export const balanceLabel = (c: ReturnCase) => {
  const b = customerBalance(c);
  return b > 0 ? `للعميل ${money(b)}` : b < 0 ? `على العميل ${money(b)}` : 'لا شيء';
};

/** The accordion panels of a case row. */
export type ReturnPanel = 'items' | 'shipping' | 'money' | 'status';

export type ReturnFilters = { tab: string; type: string; money: string; fault: string; search: string };

/** Whether a case passes the tab, the filters and the search (number, order, customer, phone). */
export function matchesReturn(c: ReturnCase, f: ReturnFilters): boolean {
  const q = f.search.trim().toLowerCase();
  if (f.tab !== 'all' && c.status !== f.tab) return false;
  if (f.type !== 'all' && c.type !== f.type) return false;
  if (f.money !== 'all' && c.moneyStatus !== f.money) return false;
  if (f.fault !== 'all' && c.faultBy !== f.fault) return false;
  if (q && !numberMatches(c.number, q) && !c.orderNumber.toLowerCase().includes(q) && !c.customerName.toLowerCase().includes(q) && !c.customerPhone.includes(q)) return false;
  return true;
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
