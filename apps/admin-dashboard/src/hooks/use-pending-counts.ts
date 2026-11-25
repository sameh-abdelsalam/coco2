import { useCollection } from '@/lib/collection';
import { ordersStore } from '@/lib/orders-store';
import { returnsStore } from '@/lib/returns-store';
import { abandonedCartsStore } from '@/lib/abandoned-carts-store';
import { collectionsStore } from '@/lib/collections-store';
import { needsActionReason } from '@/lib/order-flow/rules';

/** A sidebar counter: how many items wait, what they are, and where a click on it goes. */
export interface PendingCount {
  count: number;
  /** Lines shown when hovering the counter, such as "2 فشل الدفع". */
  breakdown: string[];
  /** Page (and tab) opened by clicking the counter. */
  to?: string;
}

const group = (reasons: string[]) => {
  const m = new Map<string, number>();
  reasons.forEach((r) => m.set(r, (m.get(r) ?? 0) + 1));
  return [...m].map(([r, n]) => `${n} ${r}`);
};

/**
 * What waits for the merchant on each sidebar page (page id -> counter). Computed from the stores,
 * never typed by hand: orders that need an action (with the reason of each), open return cases,
 * carts not recovered yet and cash still held by a carrier.
 */
export function usePendingCounts(): Record<string, PendingCount> {
  const [orders] = useCollection(ordersStore);
  const [returns] = useCollection(returnsStore);
  const [carts] = useCollection(abandonedCartsStore);
  const [collections] = useCollection(collectionsStore);
  const reasons = orders.map(needsActionReason).filter((r): r is string => !!r);
  const openCases = returns.filter((r) => r.status !== 'closed');
  const held = collections.filter((c) => c.status === 'held');
  const lost = carts.filter((c) => c.status === 'abandoned');
  return {
    orders: { count: reasons.length, breakdown: group(reasons), to: '/orders?tab=needs_action' },
    returns: { count: openCases.length, breakdown: [`${openCases.length} حالة لم تُغلق بعد`] },
    'abandoned-carts': { count: lost.length, breakdown: [`${lost.length} سلة لم يكمل أصحابها الطلب`] },
    collections: { count: held.length, breakdown: [`${held.length} مبلغ حصّله المندوب ولم يُورَّد`] },
  };
}
