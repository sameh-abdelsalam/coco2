import { api, errorMessage } from '@/lib/api/client';
import { loadIntegrations } from '@/lib/api/integrations-api';
import { createCollection } from '@/lib/collection';
import { integrationsStore } from '@/lib/integrations-store';
import { applyAccountAction, type AccountAction, type AccountEntryKind } from '@/lib/carrier-billing';

/** One movement on the store's account with a shipping company (newest first in the store). */
export interface CarrierAccountEntry {
  id: string;
  appId: string;
  kind: AccountEntryKind;
  /** Signed for a correction, positive otherwise (EGP). */
  amount: number;
  /** The balance, or the amount owed, after the movement (EGP). */
  after: number;
  channel?: string;
  reference?: string;
  note?: string;
  by?: string;
  createdAt: string;
}

/**
 * Account movements of every shipping company, read per company from
 * `/admin/integrations/{id}/account`.
 */
export const carrierAccountStore = createCollection<CarrierAccountEntry>([]);

interface ServerEntry extends Omit<CarrierAccountEntry, 'id' | 'appId'> {
  id: number;
}

/** The newest read of each company: an older one that answers late must not hide a movement just saved. */
const newest = new Map<string, number>();

/** Loads a company's latest movements (on the API); a failure is returned as a message. */
export async function loadCarrierAccount(appId: string): Promise<string | undefined> {
  const mine = (newest.get(appId) ?? 0) + 1;
  newest.set(appId, mine);
  try {
    const res = await api<{ data: ServerEntry[] | null }>('GET', `/admin/integrations/${appId}/account`);
    if (newest.get(appId) !== mine) return undefined;
    const list = (res.data ?? []).map((e) => ({ ...e, id: `ca_${e.id}`, appId }));
    carrierAccountStore.set((prev) => [...list, ...prev.filter((e) => e.appId !== appId)]);
    return undefined;
  } catch (e) {
    return errorMessage(e);
  }
}

/** Records a top-up, a payment or a correction. Returns the error message, or undefined when saved. */
export async function recordCarrierAccount(appId: string, action: AccountAction): Promise<string | undefined> {
  const app = integrationsStore.get(appId);
  const billing = app?.settings.billing;
  if (!app || !billing) return 'شركة الشحن غير موجودة.';
  const result = applyAccountAction(billing, action);
  if (typeof result === 'string') return result;
  try {
    await api('POST', `/admin/integrations/${appId}/account`, action);
  } catch (e) {
    return errorMessage(e);
  }
  // The movement is saved: the window closes at once and the balance reads again behind it. Before,
  // it waited for both reads (and a failed read showed the saved movement as an error), so the
  // dialog stayed open with its spinner (third live review, G-7).
  void Promise.all([loadIntegrations(), loadCarrierAccount(appId)]).catch(() => undefined);
  return undefined;
}
