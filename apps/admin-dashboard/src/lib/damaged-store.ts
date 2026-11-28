import { createCollection } from '@/lib/collection'
import { deleteRecords, recordAction, saveRecord } from '@/lib/api/records'

/** Where a damaged item came from. */
export type DamageSource = 'return' | 'warehouse' | 'shipping'

export const DAMAGE_SOURCES: { id: DamageSource; label: string }[] = [
  { id: 'return', label: 'من مرتجع' },
  { id: 'shipping', label: 'تلف أثناء الشحن' },
  { id: 'warehouse', label: 'تلف في المخزن' },
]

/** What happened to the damaged item. */
export type DamageStatus = 'pending' | 'written_off' | 'repaired' | 'to_supplier' | 'claimed'

export const DAMAGE_STATUSES: { id: DamageStatus; label: string; color: string; solid: string }[] = [
  { id: 'pending', label: 'بانتظار القرار', color: 'text-amber-600', solid: 'bg-amber-500' },
  { id: 'written_off', label: 'شُطب كخسارة', color: 'text-rose-600', solid: 'bg-rose-600' },
  { id: 'repaired', label: 'أُصلح وعاد للمخزون', color: 'text-[#15803D]', solid: 'bg-[#16A34A]' },
  { id: 'to_supplier', label: 'أُعيد للمورد', color: 'text-sky-600', solid: 'bg-sky-600' },
  { id: 'claimed', label: 'عُوّض من شركة الشحن', color: 'text-violet-600', solid: 'bg-violet-600' },
]

export interface DamagedItem {
  id: string
  /** Its number in the unified numbering (CU-1001, PR-1001, ...), given by the API. */
  number?: string
  productName: string
  variant?: string
  quantity: number
  /** Purchase cost of one piece (EGP); the loss is quantity x unitCost. */
  unitCost: number
  source: DamageSource
  /** Linked order and return case, when the damage came from a return. */
  orderNumber?: string
  returnId?: string
  reason?: string
  /** ISO date. */
  date: string
  status: DamageStatus
}

export const damageLoss = (d: DamagedItem) => (d.status === 'repaired' || d.status === 'claimed' ? 0 : d.quantity * d.unitCost)



/** Damaged goods, loaded from the API after sign-in. */
export const damagedStore = createCollection<DamagedItem>([])

/** Damaged goods on the API (`/admin/damaged`). */
export const remoteDamaged = { store: damagedStore, path: '/damaged' }

type DamagedInput = Omit<DamagedItem, 'id' | 'date'>

/** Saves a new damaged record or changes one; returns the error message, or undefined when saved. */
export const saveDamaged = (existingId: string | undefined, data: DamagedInput) =>
  saveRecord(remoteDamaged, existingId, data)

/** Records what happened to the damaged pieces. */
export const setDamageStatus = (id: string, status: DamageStatus) =>
  recordAction(remoteDamaged, 'PUT', `${id}/status`, { status })

export const deleteDamaged = (ids: string[]) => deleteRecords(remoteDamaged, ids)
