import { useServerPage, type ServerList } from '@/hooks/use-server-page';
import { ordersChanged, ordersStore } from '@/lib/orders-store';
import { cachedOrdersPage, fetchOrdersPage, type OrdersListPage } from '@/lib/api/orders-api';
import type { FullOrder } from '@/types';

const ORDERS_LIST: ServerList<FullOrder, OrdersListPage> = {
  store: ordersStore,
  fetchPage: fetchOrdersPage,
  cached: cachedOrdersPage,
  changed: ordersChanged,
  areas: ['orders'],
  errorTitle: 'تعذّر تحميل الطلبات',
};

/**
 * One page of the orders list from GET /admin/orders (the first page is read ahead at sign-in, and
 * every query opens on its last answer, so the table never shows empty first).
 */
export const useOrdersPage = (query: string, searchKey: string) => useServerPage(ORDERS_LIST, query, searchKey);
