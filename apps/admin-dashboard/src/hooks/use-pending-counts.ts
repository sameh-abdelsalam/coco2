import { useCollection } from '@/lib/collection';
import { attentionStore } from '@/lib/api/attention-api';
import { ATTENTION_TAB } from '@/lib/attention';

/** A sidebar counter: how many records wait for the merchant, and where a click on it goes. */
export interface PendingCount {
  count: number;
  /** Page and tab opened by clicking the counter: the page's "تحتاج تدخّلك" tab (orders: «يحتاج إجراء»). */
  to?: string;
}

/**
 * What waits for the merchant on each sidebar page (page id -> counter), counted by the server
 * (`GET /admin/attention`, internal/attention) with the same rules as each page's "تحتاج تدخّلك"
 * tab, never typed by hand, so the counter always equals the tab. The dashboard holds only the
 * records it has read, so it never counts them itself.
 */
export function usePendingCounts(): Record<string, PendingCount> {
  const [server] = useCollection(attentionStore);
  const count = (id: string) => server.find((x) => x.id === id)?.count ?? 0;
  const at = `?tab=${ATTENTION_TAB}`;
  return {
    orders: { count: count('orders'), to: '/orders?tab=action_needed' },
    returns: { count: count('returns'), to: `/returns${at}` },
    'abandoned-carts': { count: count('abandoned-carts'), to: `/abandoned-carts${at}` },
    'suspect-orders': { count: count('suspect-orders'), to: '/suspect-orders' },
    collections: { count: count('collections'), to: `/collections${at}` },
    damaged: { count: count('damaged'), to: `/damaged${at}` },
  };
}
