// The cart lives on the coco server (storefront_carts), so the merchant sees abandoned carts and
// the server prices everything. The browser keeps only the cart id.

import { useSyncExternalStore } from 'react';
import { storageKey } from '../coco/paths';
import { coco, CocoError } from '../coco/client';
import { currentAttribution } from '../coco/attribution';
import { track } from '../coco/tracking';
import type { Cart, CartPatch, CheckoutInput, OrderResult } from '../coco/types';

// One cart per store: every store shares the platform domain's storage.
const CART_ID_KEY = storageKey('coco_cart_id');

let cart: Cart | null = null;
const listeners = new Set<() => void>();

// Every change sends the whole cart, and the server keeps the list it receives last, so two
// changes in flight together each erase the other's work (and both would make a new cart when
// the old one is ordered). Changes run one at a time, each from the cart the last change saved.
let turn: Promise<unknown> = Promise.resolve();

function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const task = turn.then(work, work);
  turn = task.then(
    () => undefined,
    () => undefined,
  );
  return task;
}

function setCart(next: Cart | null) {
  cart = next;
  try {
    if (next) localStorage.setItem(CART_ID_KEY, next.id);
    else localStorage.removeItem(CART_ID_KEY);
  } catch {
    // Private mode: the cart still works for this visit.
  }
  listeners.forEach((l) => l());
}

export const getCart = () => cart;

export function useCart(): Cart | null {
  return useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, getCart);
}

/**
 * Reopens the visitor's cart at start-up. A recovery message link (?cart=<token>) wins: it opens
 * the same cart on any device, with the customer's details. A cart that is gone or already ordered
 * is forgotten.
 */
export async function restoreCart(): Promise<void> {
  const url = new URL(window.location.href);
  const token = url.searchParams.get('cart');
  if (token) {
    url.searchParams.delete('cart');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    try {
      const c = await coco.get<Cart>(`/carts/restore/${encodeURIComponent(token)}`);
      if (!c.orderNumber) {
        setCart(c);
        return;
      }
    } catch {
      // A wrong or old link: fall back to the cart this browser already has.
    }
  }
  let id: string | null = null;
  try {
    id = localStorage.getItem(CART_ID_KEY);
  } catch {
    return;
  }
  if (!id) return;
  try {
    const c = await coco.get<Cart>(`/carts/${id}`);
    setCart(c.orderNumber ? null : c);
  } catch (err) {
    if (err instanceof CocoError && err.status === 404) setCart(null);
  }
}

/** Reads the open cart again, after the merchant changed a price or stopped a product. */
export const refreshCart = () =>
  inTurn(async () => {
    if (!cart) return;
    try {
      const c = await coco.get<Cart>(`/carts/${cart.id}`);
      if (!c.orderNumber) setCart(c);
    } catch {
      // The cart on the screen stays; the server prices it again at checkout.
    }
  });

/** Sends a change; makes the cart first when there is none, or a new one when it was ordered. */
async function applyPatch(patch: CartPatch): Promise<Cart> {
  if (cart) {
    try {
      const c = await coco.patch<Cart>(`/carts/${cart.id}`, patch);
      setCart(c);
      return c;
    } catch (err) {
      if (!(err instanceof CocoError) || (err.status !== 404 && err.code !== 'cart_ordered')) throw err;
      setCart(null);
    }
  }
  const c = await coco.post<Cart>('/carts', { ...patch, attribution: currentAttribution() });
  setCart(c);
  return c;
}

export function patchCart(patch: CartPatch): Promise<Cart> {
  return inTurn(() => applyPatch(patch));
}

const lines = () => (cart?.items || []).map((l) => ({ productId: l.productId, variantId: l.variantId, quantity: l.quantity }));

const MAX_QUANTITY = 99;

/** Puts one variant in the cart; returns the Arabic problem when the server reports one. When it is there
 * already: `add` adds the pieces, `set` makes it this quantity, `keep` leaves it (buy now never piles up). */
export function addToCart(productId: string, variantId: string, quantity: number, mode: 'add' | 'set' | 'keep' = 'add'): Promise<string | null> {
  const qty = Math.max(1, Math.min(MAX_QUANTITY, Math.floor(quantity) || 1));
  return inTurn(async () => {
    const items = lines();
    const existing = items.find((i) => i.productId === productId && i.variantId === variantId);
    const before = existing?.quantity ?? 0;
    const after = mode === 'add' ? Math.min(MAX_QUANTITY, before + qty) : mode === 'keep' && before ? before : qty;
    if (existing) existing.quantity = after;
    else items.push({ productId, variantId, quantity: after });
    const c = await applyPatch({ items });
    const line = c.items.find((l) => l.productId === productId && l.variantId === variantId);
    const added = after - before;
    if (line && added > 0 && !c.problems.products) {
      track('AddToCart', { cartId: c.id, value: line.unitPrice * added, items: [{ id: productId, name: line.name, price: line.unitPrice, quantity: added }] });
    }
    return c.problems.products || null;
  });
}

export function setLineQuantity(index: number, quantity: number): Promise<Cart> {
  return inTurn(async () => {
    const items = lines();
    if (!items[index]) return cart!;
    items[index].quantity = Math.max(0, Math.min(MAX_QUANTITY, Math.floor(quantity) || 0));
    return applyPatch({ items });
  });
}

export const removeLine = (index: number) => setLineQuantity(index, 0);

/** The order is placed from the cart the last change saved, so it waits for any change in flight
 *  (a details patch landing after the order made a phantom empty cart). */
export function checkoutCart(input: CheckoutInput): Promise<OrderResult> {
  return inTurn(() => {
    if (!cart) throw new CocoError(422, 'validation_failed', 'السلة فارغة.', { products: 'السلة فارغة.' });
    return coco.post<OrderResult>(`/carts/${cart.id}/checkout`, input);
  });
}

/** After an order the cart is done; the next visit starts a new one. */
export const forgetCart = () => setCart(null);
