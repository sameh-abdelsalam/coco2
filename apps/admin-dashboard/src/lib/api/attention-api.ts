import { api } from '@/lib/api/client';
import { createCollection } from '@/lib/collection';
import { ordersChanged } from '@/lib/orders-store';

/**
 * What waits for the merchant on each page, counted by the server (GET /admin/attention, same rules
 * as lib/attention.ts): one entry per sidebar page id. Used where the dashboard no longer holds
 * every record, starting with orders.
 */
export const attentionStore = createCollection<{ id: string; count: number }>([]);

/** Reads the counters again; a failure keeps the last ones on screen. */
export async function loadAttention() {
  try {
    const res = await api<{ data: Record<string, number> }>('GET', '/admin/attention');
    attentionStore.set(Object.entries(res.data).map(([id, count]) => ({ id, count })));
  } catch {
    // The counters are a hint; the next change or reload reads them again.
  }
}

let timer: number | undefined;
// A change to the orders may change the counters too.
ordersChanged.subscribe(() => {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void loadAttention(), 500);
});
