import { runFew } from '@/lib/api/records';
import { ApiError, api, withSharedApproval } from '@/lib/api/client';
import { ordersChanged, ordersStore } from '@/lib/orders-store';
import { putRecords } from '@/lib/api/records';
import type { FullOrder } from '@/types';

/**
 * Orders on the API. The server answers each order with its derived fields already computed
 * (statusView, paymentStatus, labels, money summary, allowed steps, refund due, why it needs
 * action), so the answer goes into the `ordersStore` cache as is and nothing is recomputed here.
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

/** Reads one page of the orders list (`query` from `orderListQuery`) into the cache. */
export async function fetchOrdersPage(query: string): Promise<OrdersListPage> {
  const res = await api<OrdersPage>('GET', `/admin/orders?${query}`);
  putRecords(ordersStore, res.orders);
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
      putRecords(ordersStore, all);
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
export async function loadOrderRecord(id: string) {
  const res = await api<{ data: FullOrder }>('GET', `/admin/orders/${id}`);
  putOrder(res.data);
}

export async function refreshOrder(id: string) {
  try {
    await loadOrderRecord(id);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) ordersStore.remove([id]);
  }
}

/**
 * Saves a new order from the create page. The server prices it again from the merchant's choices
 * (`shippingManual`: keep the typed shipping price; `addCarried`: add what the customer owes from
 * earlier returns), then numbers it and starts its confirmation.
 */
export async function createOrder(o: FullOrder, opts: { startConfirmed: boolean; shippingManual: boolean; addCarried: boolean; itemPricesManual?: boolean }): Promise<FullOrder> {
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
    shippingFee: o.shippingFee,
    shippingManual: opts.shippingManual,
    addCarried: opts.addCarried,
    itemPricesManual: opts.itemPricesManual ?? false,
    discountCode: o.discountCode,
    carrier: o.carrier,
    paymentPlan: o.paymentPlan,
    depositAmount: o.depositAmount,
    transfer: o.transfer && { channel: o.transfer.channel, arrived: o.transfer.state === 'matched', reference: o.transfer.reference },
    startConfirmed: opts.startConfirmed,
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
  // The orders the server did delete leave the screen even when a later one fails: before, one
  // failure kept every deleted order on the list as if it still existed.
  const deleted: string[] = [];
  try {
    await withSharedApproval(async () => {
      await runFew(ids, async (id) => {
        await api('DELETE', `/admin/orders/${id}`, undefined, { pin });
        deleted.push(id);
      });
    });
  } finally {
    if (deleted.length) {
      ordersStore.remove(deleted);
      ordersChanged.emit();
    }
  }
}

/** What the merchant chose on the create-order page; the server prices it (POST /admin/orders/quote). */
export interface OrderQuoteRequest {
  items: { name: string; variant?: string; quantity: number }[];
  customerPhone: string;
  customerGovernorate: string;
  customerArea?: string;
  carrier: string;
  paymentPlan: 'cod' | 'wallet' | 'deposit';
  transfer?: { channel: string; arrived: boolean; reference: string };
  discountCode: string;
  /** The merchant typed the shipping price (shippingFee) instead of the method's price. */
  shippingManual: boolean;
  shippingFee: number;
  /** The deposit the merchant typed (0: the store's rule). */
  depositAmount: number;
  /** Collect what the customer owes from earlier returns with this order. */
  addCarried: boolean;
}

/** The server's price of an order before it is saved: the same amounts it saves. */
export interface OrderQuote {
  totals: {
    products: number;
    codeDiscount: number;
    prepaidDiscount: number;
    shipping: number;
    freeShipping: boolean;
    codFee: number;
    extraFee: number;
    carried?: number;
    total: number;
    plan: 'cod' | 'wallet' | 'deposit';
    payNow: number;
    payOnDelivery: number;
  };
  owed: number;
  owedOrders: string[];
  depositSuggested: number;
  carrier: string;
  carrierLabel: string;
  paymentChannel: string;
  /** Problems keyed by the create page's fields, in the server's words. */
  errors: Record<string, string>;
}

/** Asks the server for an order's money; nothing is saved. */
export async function quoteOrder(req: OrderQuoteRequest, signal?: AbortSignal): Promise<OrderQuote> {
  const res = await api<{ data: OrderQuote }>('POST', '/admin/orders/quote', req, { readOnly: true, signal });
  return res.data;
}

/**
 * Marks a refused order as the courier's mistake, or takes the mark back (owner, 2026-12-09):
 * the refusal stays in this store's record and leaves the customer's platform rating.
 */
export async function disputeRefusal(id: string, disputed: boolean): Promise<FullOrder> {
  const res = await api<{ data: FullOrder }>('POST', `/admin/orders/${id}/refusal-disputed`, { disputed });
  putOrder(res.data);
  return res.data;
}
