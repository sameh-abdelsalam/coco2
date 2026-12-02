import { productsStore } from '@/lib/products-store';
import type { OrderItem } from '@/types';

/**
 * Stock as the dashboard shows it: shortages before a step and the cost of pieces. Stock itself
 * moves only on the server (confirming takes pieces out; cancelling, refusing or returning good
 * pieces puts them back). Pieces of products that are not in the catalog are not tracked.
 */

const findVariant = (name: string, variant?: string) => {
  const p = productsStore.getAll().find((x) => x.name === name);
  const v = p?.variants.find((x) => x.name === variant) ?? (p?.variants.length === 1 ? p.variants[0] : undefined);
  return p && v ? { product: p, variant: v } : undefined;
};

/** Pieces the stock cannot cover, as readable lines ("فستان - أحمر: المتاح 1 والمطلوب 2"). */
export function stockShortages(items: OrderItem[]): string[] {
  const need = new Map<string, { label: string; qty: number; available: number }>();
  for (const i of items) {
    const f = findVariant(i.name, i.variant);
    if (!f) continue;
    const key = f.variant.id;
    const prev = need.get(key);
    need.set(key, { label: `${i.name}${i.variant ? ` - ${i.variant}` : ''}`, qty: (prev?.qty ?? 0) + i.quantity, available: f.variant.stock });
  }
  return [...need.values()].filter((n) => n.qty > n.available).map((n) => `${n.label}: المتاح ${n.available} والمطلوب ${n.qty}`);
}

/** Purchase cost of one piece (EGP), used to value damaged and lost goods. */
export const unitCostOf = (name: string, variant?: string) => {
  const p = productsStore.getAll().find((x) => x.name === name);
  const v = p?.variants.find((x) => x.name === variant) ?? p?.variants[0];
  return v?.costPrice ?? 0;
};

/** Purchase cost of a list of pieces. */
export const piecesCost = (items: OrderItem[]) => items.reduce((s, i) => s + unitCostOf(i.name, i.variant) * i.quantity, 0);
