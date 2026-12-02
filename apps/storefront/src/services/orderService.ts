// Orders after checkout: the customer's tracking view and the transfer's transaction number.
// The last order placed in this browser is kept with its phone, so the order page opens at once.

import { storageKey } from '../koko/paths';
import { koko } from '../koko/client';
import type { OrderResult, TrackedOrder } from '../koko/types';

const LAST_ORDER_KEY = storageKey('koko_last_order');

export interface PlacedOrder {
  result: OrderResult;
  phone: string;
  customerName: string;
  paymentName: string;
}

export function rememberOrder(order: PlacedOrder) {
  try {
    localStorage.setItem(LAST_ORDER_KEY, JSON.stringify(order));
  } catch {
    // Without storage the page asks for the phone number instead.
  }
}

export function lastOrder(orderNumber: string): PlacedOrder | null {
  try {
    const raw = localStorage.getItem(LAST_ORDER_KEY);
    const order: PlacedOrder | null = raw ? JSON.parse(raw) : null;
    return order && order.result.orderNumber === orderNumber ? order : null;
  } catch {
    return null;
  }
}

export const trackOrder = (orderNumber: string, phone: string) =>
  koko.get<TrackedOrder>(`/orders/${encodeURIComponent(orderNumber)}?phone=${encodeURIComponent(phone)}`);

export const sendTransferReference = (orderNumber: string, phone: string, reference: string, senderPhone: string) =>
  koko.post<{ message: string }>(`/orders/${encodeURIComponent(orderNumber)}/transfer-reference`, { phone, reference, senderPhone });

/** The newest orders of a phone, for tracking by phone number (owner, 2026-12-02). */
export const trackByPhone = (phone: string) =>
  koko.get<{ data: TrackedOrder[] }>(`/orders?phone=${encodeURIComponent(phone)}`).then((r) => r.data);
