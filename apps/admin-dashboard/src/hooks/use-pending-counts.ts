import { useCollection } from '@/lib/collection';
import { ordersStore } from '@/lib/orders-store';
import { returnsStore } from '@/lib/returns-store';
import { abandonedCartsStore } from '@/lib/abandoned-carts-store';
import { collectionsStore } from '@/lib/collections-store';
import { damagedStore } from '@/lib/damaged-store';
import { needsActionReason } from '@/lib/order-flow/rules';
import { ATTENTION_TAB, cartAttention, collectionAttention, damagedAttention, returnAttention } from '@/lib/attention';

/** A sidebar counter: how many records wait for the merchant, and where a click on it goes. */
export interface PendingCount {
  count: number;
  /** Page and tab opened by clicking the counter: the page's "تحتاج تدخّلك" tab. */
  to?: string;
}

/**
 * What waits for the merchant on each sidebar page (page id -> counter). Computed from the stores
 * with the same rules as each page's "تحتاج تدخّلك" tab (lib/attention.ts, needsActionReason for
 * orders), never typed by hand, so the counter always equals the tab.
 */
export function usePendingCounts(): Record<string, PendingCount> {
  const [orders] = useCollection(ordersStore);
  const [returns] = useCollection(returnsStore);
  const [carts] = useCollection(abandonedCartsStore);
  const [collections] = useCollection(collectionsStore);
  const [damaged] = useCollection(damagedStore);
  const count = <T,>(list: T[], why: (x: T) => string | undefined) => list.filter((x) => !!why(x)).length;
  const at = `?tab=${ATTENTION_TAB}`;
  return {
    orders: { count: count(orders, needsActionReason), to: '/orders?tab=needs_action' },
    returns: { count: count(returns, returnAttention), to: `/returns${at}` },
    'abandoned-carts': { count: count(carts, cartAttention), to: `/abandoned-carts${at}` },
    collections: { count: count(collections, collectionAttention), to: `/collections${at}` },
    damaged: { count: count(damaged, damagedAttention), to: `/damaged${at}` },
  };
}
