import { useEffect, useMemo, useState } from 'react';
import { useCollection } from '@/lib/collection';
import { ordersStore } from '@/lib/orders-store';
import { fetchOrdersPage } from '@/lib/api/orders-api';
import type { FullOrder } from '@/types';

/** Wait after the last key typed before asking the server. */
const SEARCH_DELAY_MS = 300;

/**
 * Orders matching a search (number, customer name, phone, city, tracking number), read from the
 * server's list so every order of the store can be found; rows come from the cache. An empty
 * search finds nothing.
 */
export function useOrderSearch(query: string, limit = 6): FullOrder[] {
  const [orders] = useCollection(ordersStore);
  const [found, setFound] = useState<{ query: string; ids: string[] }>({ query: '', ids: [] });
  const q = query.trim();

  useEffect(() => {
    if (!q) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      fetchOrdersPage(new URLSearchParams({ search: q, limit: String(limit) }).toString())
        .then((res) => alive && setFound({ query: q, ids: res.ids }))
        .catch(() => undefined);
    }, SEARCH_DELAY_MS);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [q, limit]);

  return useMemo(() => {
    if (!q || found.query !== q) return [];
    const byId = new Map(orders.map((o) => [o.id, o]));
    return found.ids.map((id) => byId.get(id)).filter((o): o is FullOrder => !!o);
  }, [orders, found, q]);
}
