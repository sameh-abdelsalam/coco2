import { api, errorMessage, isApiMode } from '@/lib/api/client';
import { refreshAfter } from '@/lib/api/sync';
import { collectionsStore } from '@/lib/collections-store';

/**
 * Remittances on the API (`/admin/collections`). The server splits fees and any missing amount
 * over the orders by their amount and writes each order's ledger, exactly as the remit window does
 * in sample mode (`local`). Each returns the error message, or undefined when saved.
 */

type Result = string | undefined;

async function attempt(orderIds: (string | undefined)[], run: () => Promise<unknown>): Promise<Result> {
  try {
    await run();
    await refreshAfter(orderIds);
    return undefined;
  } catch (e) {
    return errorMessage(e);
  }
}

/** Records one remittance for several collection lines: what arrived, the fees, and the reference. */
export function remitCollections(ids: string[], arrived: number, fees: number, reference: string, local: () => void): Promise<Result> {
  if (!isApiMode) {
    local();
    return Promise.resolve(undefined);
  }
  const orderIds = ids.map((id) => collectionsStore.get(id)?.orderId);
  return attempt(orderIds, () => api('POST', '/admin/collections/remit', { collectionIds: ids, arrivedAmount: arrived, fees, reference }));
}

/** Closes a short remittance: the missing money arrived, or it becomes the holder's fees. */
export function resolveShort(id: string, arrived: boolean, local: () => void): Promise<Result> {
  if (!isApiMode) {
    local();
    return Promise.resolve(undefined);
  }
  return attempt([collectionsStore.get(id)?.orderId], () => api('POST', `/admin/collections/${id}/resolve-short`, { mode: arrived ? 'received' : 'fees' }));
}
