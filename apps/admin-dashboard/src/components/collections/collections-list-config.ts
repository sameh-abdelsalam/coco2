import { TABLE_PAGE_SIZE } from '@/components/data-table';
import { cn } from 'cn';
import type { CsvColumn } from '@/components/data-table';
import { COLLECTION_STATUSES, netAmount, type CollectionItem, type CollectionStatus } from '@/lib/collections-store';
import { numberMatches } from '@/lib/record-numbers';

export const PAGE_SIZE = TABLE_PAGE_SIZE;
export const statusOf = (id: CollectionStatus) => COLLECTION_STATUSES.find((s) => s.id === id)!;

/** A small action button inside the status accordion; the primary one is green. */
export const actionBtn = (primary: boolean) =>
  cn('motion-micro motion-press px-3 py-1.5 rounded-control text-xs font-bold border cursor-pointer', primary ? 'bg-[#0F9D58] text-white border-transparent' : 'bg-white text-[#333333] border-[#C8C8C8]');
export const dateLabel = (iso?: string) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' }) : '');

/** The accordion panels of a collection row. */
export type CollectionPanel = 'amount' | 'status';

export type CollectionFilters = { tab: string; holder: string; type: string; search: string };

/** Whether an amount passes the tab, the holder and type filters and the search (remittance number, order, customer). */
export function matchesCollection(c: CollectionItem, f: CollectionFilters): boolean {
  const q = f.search.trim().toLowerCase();
  if (f.tab !== 'all' && c.status !== f.tab) return false;
  if (f.holder !== 'all' && c.holder !== f.holder) return false;
  if (f.type !== 'all' && c.holderType !== f.type) return false;
  if (q && !numberMatches(c.remittanceNumber, q) && !c.orderNumber.toLowerCase().includes(q) && !c.customerName.toLowerCase().includes(q)) return false;
  return true;
}

export const COLLECTION_CSV_COLUMNS: CsvColumn<CollectionItem>[] = [
    { header: 'رقم الطلب', value: (c) => c.orderNumber },
    { header: 'العميل', value: (c) => c.customerName },
    { header: 'الجهة', value: (c) => c.holder },
    { header: 'المبلغ المحصَّل', value: (c) => c.amount },
    { header: 'الرسوم', value: (c) => c.fees },
    { header: 'الصافي', value: (c) => netAmount(c) },
    { header: 'الحالة', value: (c) => statusOf(c.status).label },
    { header: 'تاريخ التحصيل', value: (c) => c.collectedAt ?? '' },
    { header: 'تاريخ التوريد', value: (c) => c.remittedAt ?? '' },
    { header: 'رقم التوريد', value: (c) => c.remittanceNumber ?? '' },
    { header: 'مرجع التوريد', value: (c) => c.remittanceRef ?? '' },
];
