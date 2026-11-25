import { useCollection } from '@/lib/collection';
import { ordersStore } from '@/lib/orders-store';
import { returnsStore } from '@/lib/returns-store';
import { abandonedCartsStore } from '@/lib/abandoned-carts-store';
import { collectionsStore } from '@/lib/collections-store';

/**
 * How many items wait for the merchant on each sidebar page (page id -> count), shown as a red
 * number next to the page name. Computed from the stores, never typed by hand:
 * new orders, open return cases, carts not recovered yet and cash still held by a carrier.
 */
export function usePendingCounts(): Record<string, number> {
  const [orders] = useCollection(ordersStore);
  const [returns] = useCollection(returnsStore);
  const [carts] = useCollection(abandonedCartsStore);
  const [collections] = useCollection(collectionsStore);
  return {
    orders: orders.filter((o) => o.deliveryStatusLabel === 'جديد').length,
    returns: returns.filter((r) => r.status !== 'closed').length,
    'abandoned-carts': carts.filter((c) => c.status === 'abandoned').length,
    collections: collections.filter((c) => c.status === 'held').length,
  };
}
