import { api, errorMessage, isApiMode } from '@/lib/api/client'
import { loadIntegrations } from '@/lib/api/integrations-api'
import { createCollection } from '@/lib/collection'
import { integrationsStore } from '@/lib/integrations-store'
import { applyAccountAction, chargeShipment, type AccountAction, type AccountEntryKind } from '@/lib/carrier-billing'

/** One movement on the store's account with a shipping company (newest first in the store). */
export interface CarrierAccountEntry {
  id: string
  appId: string
  kind: AccountEntryKind
  /** Signed for a correction, positive otherwise (EGP). */
  amount: number
  /** The balance, or the amount owed, after the movement (EGP). */
  after: number
  channel?: string
  reference?: string
  note?: string
  by?: string
  createdAt: string
}

/**
 * Account movements of every shipping company. On the API they are read per company from
 * `/admin/integrations/{id}/account`; without the API they are kept here as they happen.
 */
export const carrierAccountStore = createCollection<CarrierAccountEntry>([])

const add = (e: Omit<CarrierAccountEntry, 'id' | 'createdAt'>) =>
  carrierAccountStore.set((prev) => [{ ...e, id: `ca_${Date.now()}_${prev.length}`, createdAt: new Date().toISOString() }, ...prev])

interface ServerEntry extends Omit<CarrierAccountEntry, 'id' | 'appId'> {
  id: number
}

/** Loads a company's latest movements (on the API); a failure is returned as a message. */
export async function loadCarrierAccount(appId: string): Promise<string | undefined> {
  if (!isApiMode) return undefined
  try {
    const res = await api<{ data: ServerEntry[] | null }>('GET', `/admin/integrations/${appId}/account`)
    const list = (res.data ?? []).map((e) => ({ ...e, id: `ca_${e.id}`, appId }))
    carrierAccountStore.set((prev) => [...list, ...prev.filter((e) => e.appId !== appId)])
    return undefined
  } catch (e) {
    return errorMessage(e)
  }
}

/** Records a top-up, a payment or a correction. Returns the error message, or undefined when saved. */
export async function recordCarrierAccount(appId: string, action: AccountAction, by: string): Promise<string | undefined> {
  const app = integrationsStore.get(appId)
  const billing = app?.settings.billing
  if (!app || !billing) return 'شركة الشحن غير موجودة.'
  const result = applyAccountAction(billing, action)
  if (typeof result === 'string') return result
  if (!isApiMode) {
    integrationsStore.update(appId, { settings: { ...app.settings, billing: result.billing } })
    add({ appId, kind: action.kind, amount: result.change, after: result.after, channel: action.channel, reference: action.reference?.trim(), note: action.note?.trim(), by })
    return undefined
  }
  try {
    await api('POST', `/admin/integrations/${appId}/account`, action)
    await Promise.all([loadIntegrations(), loadCarrierAccount(appId)])
    return undefined
  } catch (e) {
    return errorMessage(e)
  }
}

/**
 * Charges a shipment to the company's account in the store and logs the movement (the API does
 * this itself when an order is shipped). Returns the activity log text, empty when nothing is charged.
 */
export function chargeCarrierLocally(appId: string, cost: number): string {
  const app = integrationsStore.get(appId)
  const billing = app?.settings.billing
  if (!app || !billing) return ''
  const charged = chargeShipment(billing, app.name, cost)
  if (!charged) return ''
  integrationsStore.update(appId, { settings: { ...app.settings, billing: charged.billing } })
  add({ appId, kind: charged.kind, amount: cost, after: charged.after, channel: charged.kind === 'paid' ? billing.payMethod : undefined })
  return charged.text
}
