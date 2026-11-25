import { createCollection } from '@/lib/collection'

/**
 * Cash-on-delivery money: collected by a shipping company or a store courier and held
 * by them until they remit it to the store.
 */
export type HolderType = 'company' | 'courier'

/** Where the money is now. */
export type CollectionStatus = 'out_for_delivery' | 'held' | 'remitted' | 'short'

export const COLLECTION_STATUSES: { id: CollectionStatus; label: string; color: string; solid: string }[] = [
  { id: 'out_for_delivery', label: 'لم يُحصَّل بعد', color: 'text-[#526174]', solid: 'bg-[#526174]' },
  { id: 'held', label: 'محصَّل ولم يُورَّد', color: 'text-amber-600', solid: 'bg-amber-500' },
  { id: 'remitted', label: 'تم التوريد', color: 'text-[#007E33]', solid: 'bg-[#00A844]' },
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
  /** Money missing from the remittance that the store claims from the carrier (status short). */
  shortAmount?: number
}

/** What the store actually receives after the holder's fees. */
export const netAmount = (c: CollectionItem) => c.amount - c.fees

const daysAgo = (n: number) => new Date(Date.now() - n * 86400_000).toISOString().slice(0, 10)

const INITIAL: CollectionItem[] = [
  { id: 'co1', orderId: 'ord_101', orderNumber: '#ORD-98241', customerName: 'طارق عبد الله', holder: 'بوسطة', holderType: 'company', amount: 850, fees: 60, status: 'held', collectedAt: daysAgo(2) },
  { id: 'co2', orderNumber: '#ORD-98252', customerName: 'منى حسن', holder: 'بوسطة', holderType: 'company', amount: 1240, fees: 75, status: 'held', collectedAt: daysAgo(3) },
  { id: 'co3', orderNumber: '#ORD-98253', customerName: 'أحمد سامي', holder: 'أرامكس', holderType: 'company', amount: 560, fees: 55, status: 'held', collectedAt: daysAgo(4) },
  { id: 'co4', orderNumber: '#ORD-98254', customerName: 'ياسمين فؤاد', holder: 'المندوب محمود علي', holderType: 'courier', amount: 430, fees: 0, status: 'held', collectedAt: daysAgo(1) },
  { id: 'co5', orderId: 'ord_104', orderNumber: '#ORD-98244', customerName: 'سارة الشريف', holder: 'بوسطة', holderType: 'company', amount: 1680, fees: 70, status: 'out_for_delivery' },
  { id: 'co6', orderNumber: '#ORD-98238', customerName: 'عمر خالد', holder: 'بوسطة', holderType: 'company', amount: 920, fees: 60, status: 'remitted', collectedAt: daysAgo(9), remittedAt: daysAgo(5), remittanceRef: 'BST-55821' },
  { id: 'co7', orderNumber: '#ORD-98236', customerName: 'هبة مصطفى', holder: 'المندوب محمود علي', holderType: 'courier', amount: 310, fees: 0, status: 'remitted', collectedAt: daysAgo(8), remittedAt: daysAgo(7), remittanceRef: 'نقدًا' },
]

/** COD collections for this session. Replace with API data when the backend is connected. */
export const collectionsStore = createCollection<CollectionItem>(INITIAL)
