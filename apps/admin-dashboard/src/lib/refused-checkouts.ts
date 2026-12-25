import { createCollection } from '@/lib/collection';
import { createSignal } from '@/lib/signal';
import { fetchRecordsPage } from '@/lib/api/records';
import type { ServerList } from '@/hooks/use-server-page';

/** A checkout the store refused, one row a day for a phone (`internal/orders/refused.go`). */
export interface RefusedCheckout {
  id: string;
  customerName: string;
  phone: string;
  products: string;
  value: number;
  reason: 'blocked' | 'busy';
  tries: number;
  lastAt: string;
  /** The customer's file, when there is one. */
  customerId?: string;
}

const store = createCollection<RefusedCheckout>([]);

/** Told by the live stream when another checkout was refused. */
export const refusedChanged = createSignal();

const fetchPage = (query: string) => fetchRecordsPage<RefusedCheckout, { data: RefusedCheckout[]; total: number }>({ store, path: '/orders/refused' }, query);

export const REFUSED_LIST: ServerList<RefusedCheckout, Awaited<ReturnType<typeof fetchPage>>> = {
  store,
  fetchPage,
  changed: refusedChanged,
  areas: ['refused-checkouts', 'orders', 'customers'],
  errorTitle: 'تعذّر تحميل المحاولات',
};
