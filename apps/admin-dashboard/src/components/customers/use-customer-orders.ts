import { useEffect, useMemo, useState } from 'react';
import { useCollection } from '@/lib/collection';
import { lastSeen, remember } from '@/lib/last-seen';
import { ordersStore } from '@/lib/orders-store';
import { fetchOrdersPage } from '@/lib/api/orders-api';
import { errorMessage } from '@/lib/api/client';
import { notify } from '@/lib/notify';
import type { FullOrder } from '@/types';

/** The customer's orders: `null` while loading, `'failed'` when the server could not be read. */
export type CustomerOrders = FullOrder[] | null | 'failed';

/**
 * The newest orders of a phone (main or extra number), read from the server; the rows come from the
 * orders cache. A failed read is reported and returned as `'failed'`, never as an empty list.
 */
export function useCustomerOrders(phone: string | undefined, limit = 30): CustomerOrders {
  const [orders] = useCollection(ordersStore);
  // The last answer for this phone shows at once while it is read again (no empty table on return).
  const [ids, setIds] = useState<string[] | null | 'failed'>(() => (phone ? (lastSeen<string[]>(`customer-orders:${phone}:${limit}`) ?? null) : null));
  useEffect(() => {
    if (!phone) return setIds([]);
    const key = `customer-orders:${phone}:${limit}`;
    setIds(lastSeen<string[]>(key) ?? null);
    let alive = true;
    fetchOrdersPage(`customer=${encodeURIComponent(phone)}&limit=${limit}`)
      .then((res) => alive && setIds(remember(key, res.ids)))
      .catch((e) => {
        if (!alive) return;
        setIds('failed');
        notify.error('تعذّر تحميل طلبات العميل', { description: errorMessage(e) });
      });
    return () => {
      alive = false;
    };
  }, [phone, limit]);
  return useMemo(() => {
    if (ids === null || ids === 'failed') return ids;
    const byId = new Map(orders.map((o) => [o.id, o]));
    return ids.map((id) => byId.get(id)).filter((o): o is FullOrder => !!o);
  }, [orders, ids]);
}
