import { createCollection } from '@/lib/collection';
import { createSignal } from '@/lib/signal';
import type { FullOrder } from '@/types';

/**
 * The orders the dashboard has read from the API (list pages, one order, the live stream): a
 * cache that every screen reads, never the whole store's list. The orders page asks the server
 * for its page (`fetchOrdersPage`).
 */
export const ordersStore = createCollection<FullOrder>([]);

/**
 * Told when the server's orders may have changed (live event, delete), so an open list reads its
 * page again. A separate signal, because reading a page also writes the cache.
 */
export const ordersChanged = createSignal();
