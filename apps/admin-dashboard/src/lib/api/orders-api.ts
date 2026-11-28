import { ApiError, api, withSharedApproval } from '@/lib/api/client';
import { ordersChanged, ordersStore } from '@/lib/orders-store';
import type { FullOrder } from '@/types';

/**
 * Orders on the API. The server answers each order with its derived fields already computed
 * (statusView, paymentStatus, labels), the same ones `withDerived` gives, so the answer goes into
 * the `ordersStore` cache as is.
 */

interface OrdersPage {
  orders: FullOrder[];
  total: number;
  /** Counters of the status tabs, over all of the store's orders. */
  tabCounts: Record<string, number>;
}

/** One page of the orders list as the server filtered it: the ids in order, the total and the tab counters. */
export interface OrdersListPage {
  ids: string[];
  total: number;
  tabCounts: Record<string, number>;
}

/** Puts many orders read from the server into the cache with one change. */
function putOrders(list: FullOrder[]) {
  const byId = new Map(list.map((o) => [o.id, o]));
  ordersStore.set((prev) => {
    const kept = prev.map((o) => byId.get(o.id) ?? o);
    const known = new Set(prev.map((o) => o.id));
    return [...list.filter((o) => !known.has(o.id)), ...kept];
  });
}

/** Reads one page of the orders list (`query` from `orderListQuery`) into the cache. */
export async function fetchOrdersPage(query: string): Promise<OrdersListPage> {
  const res = await api<OrdersPage>('GET', `/admin/orders?${query}`);
  putOrders(res.orders);
  const page = { ids: res.orders.map((o) => o.id), total: res.total, tabCounts: res.tabCounts };
  pageCache.set(query, page);
  return page;
}

/**
 * The last answer for each list query, kept for the session (owner, 2026-11-29: tables must not
 * open empty and then jump). The list opens on it at once and the server's fresh answer replaces it.
 */
const pageCache = new Map<string, OrdersListPage>();
export const cachedOrdersPage = (query: string) => pageCache.get(query) ?? null;

/** Every order matching a list query, page by page, also put in the cache (export, small sets a screen needs whole). */
export async function fetchAllOrders(queryOfPage: (page: number) => string): Promise<FullOrder[]> {
  const all: FullOrder[] = [];
  for (let page = 1; ; page++) {
    const res = await api<OrdersPage>('GET', `/admin/orders?${queryOfPage(page)}`);
    all.push(...res.orders);
    if (all.length >= res.total || res.orders.length === 0) {
      putOrders(all);
      return all;
    }
  }
}

/**
 * After sign-in and after the stream reconnects: the orders list as it first opens (`firstPageQuery`)
 * into the cache, so the list opens full and the home page and message previews have the newest
 * orders, then every open list reads its page again. The whole list
 * is never loaded: each screen asks the server for what it shows.
 */
export async function loadOrders(firstPageQuery: string) {
  await fetchOrdersPage(firstPageQuery);
  ordersChanged.emit();
}

/** Puts the server's copy of one order into the store (added at the top when new). */
export function putOrder(o: FullOrder) {
  if (ordersStore.get(o.id)) ordersStore.update(o.id, () => o);
  else ordersStore.add(o);
}

/**
 * Reads one order again (after a live event) and puts it in the store. Only a 404 (the order was
 * deleted) removes it; a network or server error keeps the last copy on screen.
 */
export async function refreshOrder(id: string) {
  try {
    const res = await api<{ data: FullOrder }>('GET', `/admin/orders/${id}`);
    putOrder(res.data);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) ordersStore.remove([id]);
  }
}

/** Saves a new order from the create page (the server numbers it and starts its confirmation). */
export async function createOrder(o: FullOrder, startConfirmed: boolean): Promise<FullOrder> {
  const res = await api<{ data: FullOrder }>('POST', '/admin/orders', {
    source: o.source,
    sourceLabel: o.sourceLabel,
    sourceColor: o.sourceColor,
    customerName: o.customerName,
    customerPhone: o.customerPhone,
    customerAltPhone: o.customerAltPhone,
    customerGovernorate: o.customerGovernorate,
    customerArea: o.customerArea,
    customerAddress: o.customerAddress,
    customerHasWhatsApp: o.customerHasWhatsApp,
    items: o.items,
    notes: o.notes,
    total: o.total,
    shippingFee: o.shippingFee,
    previousDue: o.previousDue,
    discountCode: o.discountCode,
    carrier: o.carrier,
    carrierLabel: o.carrierLabel,
    paymentPlan: o.paymentPlan,
    paymentChannel: o.paymentChannel,
    depositAmount: o.depositAmount,
    transfer: o.transfer && { channel: o.transfer.channel, arrived: o.transfer.state === 'matched', reference: o.transfer.reference },
    startConfirmed,
  });
  putOrder(res.data);
  return res.data;
}

/** Saves the edit page: details and products (the server swaps held stock and recomputes the total). */
export async function updateOrder(o: FullOrder): Promise<FullOrder> {
  const res = await api<{ data: FullOrder }>('PUT', `/admin/orders/${o.id}`, {
    customerName: o.customerName,
    customerPhone: o.customerPhone,
    customerAltPhone: o.customerAltPhone,
    customerGovernorate: o.customerGovernorate,
    customerArea: o.customerArea,
    customerAddress: o.customerAddress,
    customerHasWhatsApp: o.customerHasWhatsApp,
    items: o.items,
    notes: o.notes,
    shippingFee: o.shippingFee,
    source: o.source,
    sourceLabel: o.sourceLabel,
    sourceColor: o.sourceColor,
  });
  putOrder(res.data);
  return res.data;
}

/**
 * Deletes orders on the server, then from the store. An employee's requests carry the approval
 * (the owner's PIN, or a manager's code once one is linked), one for the whole batch.
 */
export async function deleteOrders(ids: string[], pin?: string) {
  await withSharedApproval(async () => {
    for (const id of ids) await api('DELETE', `/admin/orders/${id}`, undefined, { pin });
  });
  ordersStore.remove(ids);
  ordersChanged.emit();
}
