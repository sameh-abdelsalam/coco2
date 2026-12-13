import { createCollection } from '@/lib/collection';
import { deleteRecords, fetchRecordsPage, recordAction, saveRecord, type RecordsPageAnswer } from '@/lib/api/records';
import { createSignal } from '@/lib/signal';

/** Where a damaged item came from. */
export type DamageSource = 'return' | 'warehouse' | 'shipping';

export const DAMAGE_SOURCES: { id: DamageSource; label: string }[] = [
  { id: 'return', label: 'من مرتجع' },
  { id: 'shipping', label: 'تلف أثناء الشحن' },
  { id: 'warehouse', label: 'تلف في المخزن' },
];

/** What happened to the damaged item. */
export type DamageStatus = 'pending' | 'written_off' | 'repaired' | 'to_supplier' | 'claimed';

export const DAMAGE_STATUSES: { id: DamageStatus; label: string; color: string; solid: string }[] = [
  { id: 'pending', label: 'بانتظار القرار', color: 'text-amber-600', solid: 'bg-amber-500' },
  { id: 'written_off', label: 'شُطب كخسارة', color: 'text-rose-600', solid: 'bg-rose-600' },
  { id: 'repaired', label: 'أُصلح وعاد للمخزون', color: 'text-[var(--c-brand)]', solid: 'bg-[var(--c-brand)]' },
  { id: 'to_supplier', label: 'أُعيد للمورد', color: 'text-sky-600', solid: 'bg-sky-600' },
  { id: 'claimed', label: 'عُوّض من شركة الشحن', color: 'text-violet-600', solid: 'bg-violet-600' },
];

export interface DamagedItem {
  id: string;
  /** Its number in the unified numbering (CU-1001, PR-1001, ...), given by the API. */
  number?: string;
  productName: string;
  variant?: string;
  quantity: number;
  /** Purchase cost of one piece (EGP); the loss is quantity x unitCost. */
  unitCost: number;
  source: DamageSource;
  /** Linked order and return case, when the damage came from a return. */
  orderNumber?: string;
  returnId?: string;
  reason?: string;
  /** ISO date. */
  date: string;
  status: DamageStatus;
  /** Why the piece waits for the merchant (sent by the server with the list). */
  attentionReason?: string;
}

export const damageLoss = (d: DamagedItem) => (d.status === 'repaired' || d.status === 'claimed' ? 0 : d.quantity * d.unitCost);

/**
 * The damaged pieces the dashboard has read: the damaged goods page asks the server for its page
 * (`fetchDamagedPage`, plan PLAN_server_calculations phase 4). A cache, never the whole list.
 */
export const damagedStore = createCollection<DamagedItem>([]);

/** Told when the server's pieces may have changed, so an open damaged goods list reads its page again. */
export const damagedChanged = createSignal();

/** Damaged goods on the API (`/admin/damaged`). */
export const remoteDamaged = { store: damagedStore, path: '/damaged' };

/** One page of the damaged goods list, with the tab counters and the sums of the filtered pieces. */
export type DamagedPage = RecordsPageAnswer<DamagedItem> & {
  ids: string[];
  tabCounts: Record<string, number>;
  summary: { loss: number; pieces: number; pending: number; recovered: number };
};

const pageCache = new Map<string, DamagedPage>();

/** Reads one page of the damaged goods list (`query` from `damagedListQuery`) into the cache. */
export async function fetchDamagedPage(query: string): Promise<DamagedPage> {
  const page = await fetchRecordsPage<DamagedItem, DamagedPage>(remoteDamaged, query);
  pageCache.set(query, page);
  return page;
}

/** The last answer for a list query, so the list opens full instead of empty. */
export const cachedDamagedPage = (query: string) => pageCache.get(query) ?? null;

/** The server query of one page of the damaged goods list (the server filters, searches and counts). */
export function damagedListQuery(f: { tab: string; source: string; search: string }, page: number, limit = 30): string {
  const q = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (f.tab !== 'all') q.set('tab', f.tab);
  if (f.source !== 'all') q.set('source', f.source);
  if (f.search.trim()) q.set('search', f.search.trim());
  return q.toString();
}

type DamagedInput = Omit<DamagedItem, 'id' | 'date'>;

/** After a write, an open damaged goods list reads its page and counters again. */
const changed = <T>(p: Promise<T>) => p.finally(() => damagedChanged.emit());

/** Saves a new damaged record or changes one; returns the error message, or undefined when saved. */
export const saveDamaged = (existingId: string | undefined, data: DamagedInput) => changed(saveRecord(remoteDamaged, existingId, data));

/** Records what happened to the damaged pieces. */
export const setDamageStatus = (id: string, status: DamageStatus) => changed(recordAction(remoteDamaged, 'PUT', `${id}/status`, { status }));

export const deleteDamaged = (ids: string[]) => changed(deleteRecords(remoteDamaged, ids));
