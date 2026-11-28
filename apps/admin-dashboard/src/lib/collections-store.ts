import { createCollection } from '@/lib/collection'

/**
 * Cash-on-delivery money: collected by a shipping company or a store courier and held
 * by them until they remit it to the store.
 */
export type HolderType = 'company' | 'courier'

/** Where the money is now. */
export type CollectionStatus = 'out_for_delivery' | 'held' | 'remitted' | 'short'

export const COLLECTION_STATUSES: { id: CollectionStatus; label: string; color: string; solid: string }[] = [
  { id: 'out_for_delivery', label: 'لم يُحصَّل بعد', color: 'text-[#555555]', solid: 'bg-[#555555]' },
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

/** Cash-on-delivery collections, loaded from the API after sign-in. */
export const collectionsStore = createCollection<CollectionItem>([])

/** Collections on the API (`/admin/collections`); lines are written by the order steps on the server. */
export const remoteCollections = { store: collectionsStore, path: '/collections' }
