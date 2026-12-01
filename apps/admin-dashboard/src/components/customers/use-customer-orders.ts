import { useEffect, useMemo, useState } from 'react';
import { useCollection } from '@/lib/collection';
import { ordersStore } from '@/lib/orders-store';
import { fetchOrdersPage } from '@/lib/api/orders-api';
import type { FullOrder } from '@/types';

/**
 * The newest orders of a phone (main or extra number), read from the server; the rows come from the
 * orders cache. `null` while loading.
 */
export function useCustomerOrders(phone: string | undefined, limit = 30): FullOrder[] | null {
  const [orders] = useCollection(ordersStore);
  const [ids, setIds] = useState<string[] | null>(null);
  useEffect(() => {
    setIds(null);
    if (!phone) return setIds([]);
    let alive = true;
    fetchOrdersPage(`customer=${encodeURIComponent(phone)}&limit=${limit}`)
      .then((res) => alive && setIds(res.ids))
      .catch(() => alive && setIds([]));
    return () => {
      alive = false;
    };
  }, [phone, limit]);
  return useMemo(() => {
    if (ids === null) return null;
    const byId = new Map(orders.map((o) => [o.id, o]));
    return ids.map((id) => byId.get(id)).filter((o): o is FullOrder => !!o);
  }, [orders, ids]);
}
