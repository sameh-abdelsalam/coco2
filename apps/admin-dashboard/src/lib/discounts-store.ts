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
  { id: 'expired', label: 'منتهي', color: 'text-[#999999]' },
  { id: 'used_up', label: 'استُنفد', color: 'text-amber-600' },
  { id: 'stopped', label: 'موقوف', color: 'text-rose-600' },
]

const today = () => new Date().toISOString().slice(0, 10)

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

const INITIAL_DISCOUNTS: Discount[] = [
  { id: 'd1', code: 'WELCOME10', type: 'percent', value: 10, used: 42, active: true },
  { id: 'd2', code: 'EID50', type: 'fixed', value: 50, minSubtotal: 500, maxUses: 200, used: 118, active: true, startsAt: '2026-11-01', endsAt: '2026-12-31' },
  { id: 'd3', code: 'BLACKFRIDAY', type: 'percent', value: 25, minSubtotal: 1000, maxUses: 100, used: 100, active: true },
  { id: 'd4', code: 'SUMMER15', type: 'percent', value: 15, used: 64, active: true, startsAt: '2026-06-01', endsAt: '2026-08-31' },
  { id: 'd5', code: 'NEWYEAR', type: 'fixed', value: 100, minSubtotal: 800, used: 0, active: true, startsAt: '2027-01-01', endsAt: '2027-01-07' },
  { id: 'd6', code: 'VIP20', type: 'percent', value: 20, maxUses: 50, used: 12, active: false },
]

/** All discount codes for this session. Replace with API data when the backend is connected. */
export const discountsStore = createCollection<Discount>(INITIAL_DISCOUNTS)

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

/** Counts one use of a code when an order that used it is saved. */
export const countDiscountUse = (code: string) => {
  const d = discountsStore.getAll().find((x) => x.code === code)
  if (d) discountsStore.update(d.id, { used: d.used + 1 })
}

/** Discount codes on the API (`/admin/discounts`). Uses are counted by the server when an order is saved. */
export const remoteDiscounts = { store: discountsStore, path: '/discounts' }

/** Saves a new code or changes one; returns the error message, or undefined when saved. */
export const saveDiscount = (existingId: string | undefined, data: Omit<Discount, 'id' | 'used'>) =>
  saveRecord(remoteDiscounts, existingId, data, () => {
    if (existingId) discountsStore.update(existingId, data)
    else discountsStore.add({ id: `d_${Date.now()}`, used: 0, ...data })
  })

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

export const deleteDiscounts = (ids: string[]) => deleteRecords(remoteDiscounts, ids, () => discountsStore.remove(ids))
