import { returnsStore } from '@/lib/returns-store';

/** Return and exchange helpers the wizard needs; saving a case is done on the server (returns-api.ts). */

/** A replacement piece sent to the customer in an exchange (any product and variant, at its own price). */
export interface ReplacementItem {
  name: string;
  variant?: string;
  quantity: number;
  unitPrice: number;
}

/** Pieces of an order already sent back in its return and exchange cases (to never return a piece twice). */
export function returnedQuantities(orderId: string, exceptCaseId?: string) {
  const byPiece = new Map<string, number>();
  let total = 0;
  for (const c of returnsStore.getAll()) {
    if (c.orderId !== orderId || c.id === exceptCaseId || c.type === 'refusal') continue;
    for (const i of c.items) {
      const key = `${i.name}|${i.variant ?? ''}`;
      byPiece.set(key, (byPiece.get(key) ?? 0) + i.quantity);
      total += i.quantity;
    }
  }
  return { byPiece, total };
}
