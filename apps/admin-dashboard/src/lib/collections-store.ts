import { createCollection } from '@/lib/collection';
import { fetchRecordsPage, type RecordsPageAnswer } from '@/lib/api/records';
import { createSignal } from '@/lib/signal';

/**
 * Cash-on-delivery money: collected by a shipping company or a store courier and held
 * by them until they remit it to the store.
 */
export type HolderType = 'company' | 'courier';

/** Where the money is now. */
export type CollectionStatus = 'out_for_delivery' | 'held' | 'remitted' | 'short';

export const COLLECTION_STATUSES: { id: CollectionStatus; label: string; color: string; solid: string }[] = [
  { id: 'out_for_delivery', label: 'لم يُحصَّل بعد', color: 'text-[#555555]', solid: 'bg-[#555555]' },
  { id: 'held', label: 'محصَّل ولم يُورَّد', color: 'text-amber-600', solid: 'bg-amber-500' },
  { id: 'remitted', label: 'تم التوريد', color: 'text-[#15803D]', solid: 'bg-[#16A34A]' },
  { id: 'short', label: 'وصل ناقصًا، قيد المطالبة', color: 'text-rose-600', solid: 'bg-rose-600' },
];

export interface CollectionItem {
  id: string;
  orderId?: string;
  orderNumber: string;
  customerName: string;
  /** Shipping company or courier holding the money. */
  holder: string;
  holderType: HolderType;
  /** Amount collected from the customer on delivery (EGP). */
  amount: number;
  /** Fees the company deducts before remitting (collection fee and shipping), EGP. */
  fees: number;
  status: CollectionStatus;
  /** ISO dates. */
  collectedAt?: string;
  remittedAt?: string;
  /** Remittance reference (transfer number or receipt). */
  remittanceRef?: string;
  /** The remittance number in the unified numbering (CL-1001), the same for orders handed over together. */
  remittanceNumber?: string;
  /** Money missing from the remittance that the store claims from the carrier (status short). */
  shortAmount?: number;
  /** Why the amount waits for the merchant (sent by the server with the list). */
  attentionReason?: string;
}

/** What the store actually receives after the holder's fees. */
export const netAmount = (c: CollectionItem) => c.amount - c.fees;

/**
 * The cash-on-delivery amounts the dashboard has read: the collections page asks the server for its
 * page (`fetchCollectionsPage`, plan PLAN_server_calculations phase 4). A cache, never the whole list.
 */
export const collectionsStore = createCollection<CollectionItem>([]);

/** Told when the server's amounts may have changed, so an open collections list reads its page again. */
export const collectionsChanged = createSignal();

/** Collections on the API (`/admin/collections`); lines are written by the order steps on the server. */
export const remoteCollections = { store: collectionsStore, path: '/collections' };

/** A summary tile: the net amount and how many orders. */
export interface CollectionTile {
  amount: number;
  count: number;
}

/** One page of the collections list, with the tab counters, the four tiles (over every amount) and the holders. */
export type CollectionsPage = RecordsPageAnswer<CollectionItem> & {
  ids: string[];
  tabCounts: Record<string, number>;
  summary: { heldCompanies: CollectionTile; heldCouriers: CollectionTile; notCollected: CollectionTile; remittedThisMonth: CollectionTile };
  holders: string[];
};

/** All collected money not yet remitted, whoever holds it: a shipping company or a store courier. */
export const heldTile = (summary: CollectionsPage['summary']): CollectionTile => ({
  amount: summary.heldCompanies.amount + summary.heldCouriers.amount,
  count: summary.heldCompanies.count + summary.heldCouriers.count,
});

const pageCache = new Map<string, CollectionsPage>();

/** Reads one page of the collections list (`query` from `collectionsListQuery`) into the cache. */
export async function fetchCollectionsPage(query: string): Promise<CollectionsPage> {
  const page = await fetchRecordsPage<CollectionItem, CollectionsPage>(remoteCollections, query);
  pageCache.set(query, page);
  return page;
}

/** The last answer for a list query, so the list opens full instead of empty. */
export const cachedCollectionsPage = (query: string) => pageCache.get(query) ?? null;
