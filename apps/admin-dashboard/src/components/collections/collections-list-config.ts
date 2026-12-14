import { TABLE_PAGE_SIZE } from '@/components/data-table';
import { cn } from 'cn';
import type { CsvColumn } from '@/components/data-table';
import { COLLECTION_STATUSES, netAmount, type CollectionItem, type CollectionStatus } from '@/lib/collections-store';

export const PAGE_SIZE = TABLE_PAGE_SIZE;
export const statusOf = (id: CollectionStatus) =>
  COLLECTION_STATUSES.find((s) => s.id === id) ?? { id, label: 'حالة غير معروفة', color: 'text-[var(--c-text-2)]', solid: 'bg-[var(--c-line-strong)]' };

/** A small action button inside the status accordion; the primary one is green. */
export const actionBtn = (primary: boolean) =>
  cn(
    'motion-micro motion-press px-3 py-1.5 rounded-control text-xs font-bold border cursor-pointer',
    primary ? 'bg-[var(--c-brand)] text-[var(--c-on-brand)] border-transparent' : 'bg-[var(--c-surface)] text-[var(--c-text)] border-[var(--c-line)]',
  );
export const dateLabel = (iso?: string) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString('ar-EG-u-nu-latn', { day: '2-digit', month: '2-digit' }) : '');

/** The accordion panels of a collection row. */
export type CollectionPanel = 'amount' | 'status';

export type CollectionFilters = { tab: string; holder: string; type: string; search: string };

/** The server query of one page of the collections list (the server filters, searches and counts). */
export function collectionsListQuery(f: CollectionFilters, page: number, limit = PAGE_SIZE): string {
  const q = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (f.tab !== 'all') q.set('tab', f.tab);
  if (f.holder !== 'all') q.set('holder', f.holder);
  if (f.type !== 'all') q.set('type', f.type);
  if (f.search.trim()) q.set('search', f.search.trim());
  return q.toString();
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
