import { createCollection } from '@/lib/collection'
import { deleteRecords, saveRecord } from '@/lib/api/records'

export type DiscountType = 'percent' | 'fixed'

export interface Discount {
  id: string
  /** Its number in the unified numbering (CU-1001, PR-1001, ...), given by the API. */
  number?: string
  /** What the customer types at checkout: English letters and digits, no spaces. */
  code: string
  type: DiscountType
  /** Percent (1-100) or a fixed amount in EGP, taken off the products subtotal. */
  value: number
  minSubtotal?: number
  maxUses?: number
  used: number
  active: boolean
  /** ISO dates (yyyy-mm-dd). */
  startsAt?: string
  endsAt?: string
}

export type DiscountState = 'active' | 'scheduled' | 'expired' | 'used_up' | 'stopped'

export const DISCOUNT_STATES: { id: DiscountState; label: string; color: string }[] = [
  { id: 'active', label: 'نشط', color: 'text-[#15803D]' },
  { id: 'scheduled', label: 'مجدول', color: 'text-sky-600' },
  { id: 'expired', label: 'منتهي', color: 'text-[#737373]' },
  { id: 'used_up', label: 'استُنفد', color: 'text-amber-600' },
  { id: 'stopped', label: 'موقوف', color: 'text-rose-600' },
]

/** Today in Cairo, the same day the server checks a code against (`discounts.Today`). */
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' })

/** The state a merchant sees: stopped, not started yet, ended, used up, or active. */
export const discountStateOf = (d: Discount): DiscountState => {
  if (!d.active) return 'stopped'
  const now = today()
  if (d.startsAt && d.startsAt > now) return 'scheduled'
  if (d.endsAt && d.endsAt < now) return 'expired'
  if (d.maxUses !== undefined && d.used >= d.maxUses) return 'used_up'
  return 'active'
}

export const discountValueLabel = (d: Pick<Discount, 'type' | 'value'>) =>
  d.type === 'percent' ? `${d.value}%` : `${d.value.toLocaleString('en-US')} ج.م`

/** Generates a code such as SAVE-7K2Q. */
export const generateDiscountCode = () =>
  'SAVE-' + Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('')


/** Discount codes, loaded from the API after sign-in. */
export const discountsStore = createCollection<Discount>([])

/** Amount a code takes off the products subtotal (never more than the subtotal). */
export const discountAmount = (d: Discount, subtotal: number) =>
  Math.min(d.type === 'percent' ? Math.round((subtotal * d.value) / 100) : d.value, subtotal)

/** Why a code cannot be used on this order now, or undefined when it can. */
export function discountBlocked(d: Discount, subtotal: number): string | undefined {
  const state = discountStateOf(d)
  if (state !== 'active') return `الكوبون ${d.code} ${DISCOUNT_STATES.find((s) => s.id === state)!.label}.`
  if (d.minSubtotal && subtotal < d.minSubtotal) return `الكوبون ${d.code} للطلبات من ${d.minSubtotal.toLocaleString('en-US')} ج.م فأكثر.`
  return undefined
}


/** Discount codes on the API (`/admin/discounts`). Uses are counted by the server when an order is saved. */
export const remoteDiscounts = { store: discountsStore, path: '/discounts' }

/** Saves a new code or changes one; returns the error message, or undefined when saved. */
export const saveDiscount = (existingId: string | undefined, data: Omit<Discount, 'id' | 'used'>) =>
  saveRecord(remoteDiscounts, existingId, data)

/** Turns codes on or off. */
export async function setDiscountsActive(ids: string[], active: boolean) {
  for (const id of ids) {
    const d = discountsStore.get(id)
    if (!d) continue
    const { id: _id, used: _used, ...rest } = d
    const error = await saveDiscount(id, { ...rest, active })
    if (error) return error
  }
  return undefined
}

export const deleteDiscounts = (ids: string[]) => deleteRecords(remoteDiscounts, ids)
