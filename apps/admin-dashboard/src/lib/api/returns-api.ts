import { api, errorMessage, isApiMode } from '@/lib/api/client';
import { putRecord } from '@/lib/api/records';
import { refreshAfter } from '@/lib/api/sync';
import { ordersStore } from '@/lib/orders-store';
import { returnsStore, type ReturnCase, type ReturnItem, type ReturnStatus } from '@/lib/returns-store';
import { receiveReturnCase, registerReturnCase, type ReplacementItem } from '@/lib/return-registration';
import { collectCaseCharge, type Actor } from '@/lib/order-flow/engine';
import type { FullOrder } from '@/types';

/**
 * Refusals, returns and exchanges on the API (`/admin/returns`). The server does what
 * `return-registration.ts` does locally (order status, stock, carrier charge, customer record,
 * replacement order), so after each write the touched orders and the other lists are read again.
 * Without the API the local functions run as before. Each returns the error message, or undefined.
 */

type Result = string | undefined;

async function write(path: string, method: 'POST' | 'PUT', body: unknown, orderIds: (string | undefined)[]): Promise<ReturnCase> {
  const res = await api<{ data: ReturnCase }>(method, `/admin/returns${path}`, body);
  putRecord(returnsStore, res.data);
  await refreshAfter([...orderIds, res.data.orderId, res.data.exchangeOrderId]);
  return res.data;
}

/** Saves a new or edited case; a new exchange also gives back its replacement order. */
export async function saveReturnCaseRemote(c: ReturnCase, isNew: boolean, replacements: ReplacementItem[], actor: Actor): Promise<{ newOrder?: FullOrder; error?: string }> {
  if (!isApiMode) return { newOrder: registerReturnCase(c, isNew, replacements, actor) };
  try {
    const saved = isNew ? await write('', 'POST', { case: c, replacements }, []) : await write(`/${c.id}`, 'PUT', c, []);
    return { newOrder: isNew && saved.exchangeOrderId ? ordersStore.get(saved.exchangeOrderId) : undefined };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

/** The pieces arrived and were checked (good ones back to the stock, damaged ones to damaged goods). */
export async function inspectReturnCase(c: ReturnCase, items: ReturnItem[], surcharge: number | undefined, actor: Actor, status: ReturnStatus): Promise<Result> {
  if (!isApiMode) {
    receiveReturnCase(c.id, items, surcharge, actor, status);
    return undefined;
  }
  try {
    await write(`/${c.id}/receive`, 'POST', { items, surcharge: surcharge ?? 0, status }, [c.orderId]);
    return undefined;
  } catch (e) {
    return errorMessage(e);
  }
}

/** Changes where the pieces are, before they arrive (with the customer, on the way). */
export async function setReturnStatus(c: ReturnCase, status: ReturnStatus): Promise<Result> {
  if (!isApiMode) {
    returnsStore.update(c.id, { status });
    return undefined;
  }
  try {
    await write(`/${c.id}`, 'PUT', { ...c, status }, [c.orderId]);
    return undefined;
  } catch (e) {
    return errorMessage(e);
  }
}

/**
 * Settles what the customer owes on a case: paid now (in the order's ledger), added to the next
 * order, or waived. Refunds are the order step "refund", not this.
 */
export async function settleReturnCase(c: ReturnCase, mode: 'collect' | 'carry_forward' | 'waive', payment: { amount: number; channel: string; reference?: string } | undefined, actor: Actor): Promise<Result> {
  if (!isApiMode) {
    if (mode === 'collect' && c.orderId && payment) {
      const failed = collectCaseCharge(c.orderId, { ...payment, reference: payment.reference ?? '' }, actor);
      if (failed) return failed;
    }
    returnsStore.update(c.id, { moneyStatus: mode === 'collect' ? 'collected' : mode === 'waive' ? 'waived' : 'carried_forward' });
    return undefined;
  }
  try {
    await write(`/${c.id}/settle`, 'POST', { mode, channel: payment?.channel ?? '', reference: payment?.reference ?? '' }, [c.orderId]);
    return undefined;
  } catch (e) {
    return errorMessage(e);
  }
}

export async function deleteReturnCase(c: ReturnCase): Promise<Result> {
  if (!isApiMode) {
    returnsStore.remove([c.id]);
    return undefined;
  }
  try {
    await api('DELETE', `/admin/returns/${c.id}`);
    returnsStore.remove([c.id]);
    await refreshAfter([c.orderId]);
    return undefined;
  } catch (e) {
    return errorMessage(e);
  }
}
