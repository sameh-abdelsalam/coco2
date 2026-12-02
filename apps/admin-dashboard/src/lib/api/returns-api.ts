import { api, errorMessage } from '@/lib/api/client';
import { putRecord } from '@/lib/api/records';
import { refreshAfter } from '@/lib/api/sync';
import { ordersStore } from '@/lib/orders-store';
import { returnsStore, type MoneyStatus, type ReturnCase, type ReturnItem, type ReturnStatus } from '@/lib/returns-store';
import type { ReplacementItem } from '@/lib/return-registration';
import type { FullOrder } from '@/types';

/**
 * Refusals, returns and exchanges on the API (`/admin/returns`). The server does what
 * `return-registration.ts` does locally (order status, stock, carrier charge, customer record,
 * replacement order), so after each write the touched orders and the other lists are read again.
 * Each returns the error message, or undefined.
 */

type Result = string | undefined;

async function write(path: string, method: 'POST' | 'PUT', body: unknown, orderIds: (string | undefined)[]): Promise<ReturnCase> {
  const res = await api<{ data: ReturnCase }>(method, `/admin/returns${path}`, body);
  putRecord(returnsStore, res.data);
  await refreshAfter([...orderIds, res.data.orderId, res.data.exchangeOrderId]);
  return res.data;
}

/**
 * Saves a new or edited case; a new exchange also gives back its replacement order. A new case's
 * money is computed by the server from `money` (the merchant's choices), never taken from `c`.
 */
export async function saveReturnCaseRemote(
  c: ReturnCase,
  isNew: boolean,
  replacements: ReplacementItem[],
  money: CaseMoneyChoices,
): Promise<{ newOrder?: FullOrder; error?: string }> {
  try {
    const saved = isNew ? await write('', 'POST', { case: c, replacements, money }, []) : await write(`/${c.id}`, 'PUT', c, []);
    return { newOrder: isNew && saved.exchangeOrderId ? ordersStore.get(saved.exchangeOrderId) : undefined };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

/** The pieces arrived and were checked (good ones back to the stock, damaged ones to damaged goods). */
export async function inspectReturnCase(c: ReturnCase, items: ReturnItem[], surcharge: number | undefined, status: ReturnStatus): Promise<Result> {
  try {
    await write(`/${c.id}/receive`, 'POST', { items, surcharge: surcharge ?? 0, status }, [c.orderId]);
    return undefined;
  } catch (e) {
    return errorMessage(e);
  }
}

/** Changes where the pieces are, before they arrive (with the customer, on the way). */
export async function setReturnStatus(c: ReturnCase, status: ReturnStatus): Promise<Result> {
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
export async function settleReturnCase(
  c: ReturnCase,
  mode: 'collect' | 'carry_forward' | 'waive',
  payment: { amount: number; channel: string; reference?: string } | undefined,
): Promise<Result> {
  try {
    await write(`/${c.id}/settle`, 'POST', { mode, channel: payment?.channel ?? '', reference: payment?.reference ?? '' }, [c.orderId]);
    return undefined;
  } catch (e) {
    return errorMessage(e);
  }
}

export async function deleteReturnCase(c: ReturnCase): Promise<Result> {
  try {
    await api('DELETE', `/admin/returns/${c.id}`);
    returnsStore.remove([c.id]);
    await refreshAfter([c.orderId]);
    return undefined;
  } catch (e) {
    return errorMessage(e);
  }
}

/** What the merchant chose in the return window; the server computes the money from it. */
export interface CaseMoneyChoices {
  /** A typed shipping cost; null: the shipping method's return or exchange price. */
  shippingCost: number | null;
  /** store | customer | half | fixed; '': the shipping method's policy. */
  payer: string;
  fixedShare: number;
  /** Lowers what the customer paid (never above the order's ledger); null: the ledger. */
  paidOverride: number | null;
  depositChoice: 'deduct' | 'keep' | 'refund_all';
  surcharge: number;
}

/** A case's money as the server computes it (`services/api/internal/returns/money.go`). */
export interface CaseMoney {
  itemsValue: number;
  suggestedCost: number;
  suggestedShare: number;
  methodName?: string;
  shippingCost: number;
  payer: 'store' | 'customer' | 'half' | 'fixed';
  paidDefault: number;
  paid: number;
  customerShare: number;
  surcharge: number;
  balance: number;
  moneyStatus: MoneyStatus;
  difference: number;
  exchangeDue: number;
}

/** The return window's question: the case so far, replacements, choices, and the case being edited. */
export interface CaseQuoteRequest {
  case: Pick<ReturnCase, 'type' | 'orderId' | 'governorate' | 'items' | 'faultBy'>;
  replacements: ReplacementItem[];
  money: CaseMoneyChoices;
  editId?: string;
}

/** Asks the server for a case's money; nothing is saved. */
export async function quoteReturnCase(req: CaseQuoteRequest, signal: AbortSignal): Promise<{ money: CaseMoney; errors: Record<string, string> }> {
  const res = await api<{ data: { money: CaseMoney; errors: Record<string, string> | null } }>('POST', '/admin/returns/quote', req, { readOnly: true, signal });
  return { money: res.data.money, errors: res.data.errors ?? {} };
}
