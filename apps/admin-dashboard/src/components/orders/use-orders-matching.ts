import { useEffect, useMemo, useState } from 'react';
import { useCollection } from '@/lib/collection';
import { ordersChanged, ordersStore } from '@/lib/orders-store';
import { fetchAllOrders } from '@/lib/api/orders-api';
import type { FullOrder } from '@/types';

/**
 * Every order matching a list filter (for example `deliveryStatus=new`), read from the server page
 * by page and again when the orders change; rows come from the cache. For small sets a screen needs
 * whole (orders waiting for confirmation), never for the full list of orders.
 */
export function useOrdersMatching(filter: string): FullOrder[] {
  const [orders] = useCollection(ordersStore);
  const [ids, setIds] = useState<string[]>([]);

  useEffect(() => {
    let alive = true;
    let timer: number | undefined;
    const load = () =>
      fetchAllOrders((page) => `${filter}&limit=200&page=${page}`)
        .then((list) => alive && setIds(list.map((o) => o.id)))
        .catch(() => undefined);
    void load();
    const unsubscribe = ordersChanged.subscribe(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void load(), 500);
    });
    return () => {
      alive = false;
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, [filter]);

  return useMemo(() => {
    const byId = new Map(orders.map((o) => [o.id, o]));
    return ids.map((id) => byId.get(id)).filter((o): o is FullOrder => !!o);
  }, [orders, ids]);
}
