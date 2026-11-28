import { useEffect, useState, type ReactNode } from 'react';
import { ordersStore } from '@/lib/orders-store';
import { refreshOrder } from '@/lib/api/orders-api';

/**
 * Makes sure one order is in the cache before its page renders: the dashboard holds only the
 * orders it has read, so a page opened from a link or a reload reads its order from the server
 * first. Renders nothing while reading; after that the page shows the order, or its own "not
 * found" card when the server answered 404.
 */
export function OrderGate({ id, children }: { id?: string; children: ReactNode }) {
  const [readyId, setReadyId] = useState<string | undefined>(() => (!id || ordersStore.get(id) ? id : undefined));

  useEffect(() => {
    if (!id || ordersStore.get(id)) {
      setReadyId(id);
      return;
    }
    let alive = true;
    void refreshOrder(id).finally(() => alive && setReadyId(id));
    return () => {
      alive = false;
    };
  }, [id]);

  return readyId === id ? <>{children}</> : null;
}
