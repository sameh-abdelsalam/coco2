import { createCollection } from '@/lib/collection'
import { INITIAL_ORDERS_DATA } from '@/lib/orders-data'

/**
 * Cash-on-delivery money: collected by a shipping company or a store courier and held
 * by them until they remit it to the store.
 */
export type HolderType = 'company' | 'courier'

/** Where the money is now. */
export type CollectionStatus = 'out_for_delivery' | 'held' | 'remitted' | 'short'

export const COLLECTION_STATUSES: { id: CollectionStatus; label: string; color: string; solid: string }[] = [
  { id: 'out_for_delivery', label: 'لم يُحصَّل بعد', color: 'text-[#64748B]', solid: 'bg-[#64748B]' },
  { id: 'held', label: 'محصَّل ولم يُورَّد', color: 'text-amber-600', solid: 'bg-amber-500' },
  { id: 'remitted', label: 'تم التوريد', color: 'text-[#15803D]', solid: 'bg-[#16A34A]' },
  { id: 'short', label: 'وصل ناقصًا، قيد المطالبة', color: 'text-rose-600', solid: 'bg-rose-600' },
]

export interface CollectionItem {
  id: string
  orderId?: string
  orderNumber: string
  customerName: string
  /** Shipping company or courier holding the money. */
  holder: string
  holderType: HolderType
  /** Amount collected from the customer on delivery (EGP). */
  amount: number
  /** Fees the company deducts before remitting (collection fee and shipping), EGP. */
  fees: number
  status: CollectionStatus
  /** ISO dates. */
  collectedAt?: string
  remittedAt?: string
  /** Remittance reference (transfer number or receipt). */
  remittanceRef?: string
  /** The remittance number in the unified numbering (CL-1001), the same for orders handed over together. */
  remittanceNumber?: string
  /** Money missing from the remittance that the store claims from the carrier (status short). */
  shortAmount?: number
}

/** What the store actually receives after the holder's fees. */
export const netAmount = (c: CollectionItem) => c.amount - c.fees

const daysAgo = (n: number) => new Date(Date.now() - n * 86400_000).toISOString().slice(0, 10)

/**
 * Sample lines built from the sample orders, so the amounts match the orders' money ledgers:
 * shipped cash orders are "not collected yet", delivered ones are held, remitted, or short.
 */
const fromOrders = (): CollectionItem[] =>
  INITIAL_ORDERS_DATA.flatMap((o): CollectionItem[] => {
    const ledger = o.ledger ?? []
    const paidBefore = ledger.filter((e) => e.kind === 'transfer' || e.kind === 'credit').reduce((s, e) => s + e.amount, 0)
    const collected = ledger.filter((e) => e.kind === 'cod_collected').reduce((s, e) => s + e.amount, 0)
    const rem = ledger.find((e) => e.kind === 'remittance')
    const base = {
      id: `co_${o.id}`,
      orderId: o.id,
      orderNumber: o.orderNumber,
      customerName: o.customerName,
      holder: o.carrierLabel,
      holderType: o.carrier.startsWith('courier:') ? ('courier' as const) : ('company' as const),
    }
    const out = o.deliveryStatus === 'shipped'
    if (out && o.total - paidBefore > 0) return [{ ...base, amount: o.total - paidBefore, fees: 0, status: 'out_for_delivery' }]
    if (!collected) return []
    if (!rem) return [{ ...base, amount: collected, fees: 0, status: 'held', collectedAt: daysAgo(1) }]
    const short = collected - rem.amount
    return [{ ...base, amount: collected, fees: rem.fee ?? 0, status: short > 0 ? 'short' : 'remitted', shortAmount: short > 0 ? short : undefined, collectedAt: daysAgo(6), remittedAt: daysAgo(2), remittanceRef: rem.reference }]
  })

const INITIAL: CollectionItem[] = fromOrders()

/** COD collections for this session. Replace with API data when the backend is connected. */
export const collectionsStore = createCollection<CollectionItem>(INITIAL)

/** Collections on the API (`/admin/collections`); lines are written by the order steps on the server. */
export const remoteCollections = { store: collectionsStore, path: '/collections' }
