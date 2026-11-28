import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCollection } from '@/lib/collection';
import { ordersChanged, ordersStore } from '@/lib/orders-store';
import { cachedOrdersPage, fetchOrdersPage, type OrdersListPage } from '@/lib/api/orders-api';
import { notify } from '@/lib/notify';
import { errorMessage } from '@/lib/api/client';
import type { FullOrder } from '@/types';

/** Wait after the last key typed in the search before asking the server. */
const SEARCH_DELAY_MS = 300;

/**
 * One page of the orders list, read from the server with the filters on screen (owner,
 * 2026-11-28: server pages, counters and search). The rows themselves are read from
 * `ordersStore`, so a step done on an order shows at once; the page is read again when the
 * filters or the page change and when the server's orders change (live stream, delete).
 */
export function useOrdersPage(query: string, searchKey: string) {
  const [orders] = useCollection(ordersStore);
  // Opens on the last answer for this query (the first page is read ahead at sign-in), so the
  // table never shows empty first; while a new page loads, the rows on screen stay until it arrives.
  const [page, setPage] = useState<OrdersListPage | null>(() => cachedOrdersPage(query));
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const ticket = ++latest.current;
    const cached = cachedOrdersPage(query);
    if (cached) setPage(cached);
    setLoading(true);
    try {
      const res = await fetchOrdersPage(query);
      if (ticket === latest.current) setPage(res);
    } catch (e) {
      if (ticket === latest.current) notify.error('تعذّر تحميل الطلبات', { description: errorMessage(e) });
    } finally {
      if (ticket === latest.current) setLoading(false);
    }
  }, [query]);

  // Typing waits a moment; any other filter or page change reads at once.
  const lastSearch = useRef(searchKey);
  useEffect(() => {
    const typed = lastSearch.current !== searchKey;
    lastSearch.current = searchKey;
    if (!typed) {
      void load();
      return;
    }
    const timer = window.setTimeout(() => void load(), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [load, searchKey]);

  useEffect(() => {
    let timer: number | undefined;
    const unsubscribe = ordersChanged.subscribe(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void load(), SEARCH_DELAY_MS);
    });
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, [load]);

  const rows = useMemo(() => {
    const byId = new Map(orders.map((o) => [o.id, o]));
    return (page?.ids ?? []).map((id) => byId.get(id)).filter((o): o is FullOrder => !!o);
  }, [orders, page]);

  return { rows, total: page?.total ?? 0, tabCounts: page?.tabCounts ?? {}, loading: loading && !page, reload: load };
}
