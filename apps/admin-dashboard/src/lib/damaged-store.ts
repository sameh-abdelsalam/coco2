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
  { id: 'repaired', label: 'أُصلح وعاد للمخزون', color: 'text-[#007E33]', solid: 'bg-[#00A844]' },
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

const today = (daysAgo = 0) => new Date(Date.now() - daysAgo * 86400_000).toISOString().slice(0, 10)

const INITIAL: DamagedItem[] = [
  { id: 'dm1', productName: 'عطر فرنسي رجالي', variant: '50 مل', quantity: 1, unitCost: 150, source: 'return', orderNumber: 'OR-10434', returnId: 'rt4', reason: 'الزجاجة وصلت مكسورة', date: today(6), status: 'pending' },
  { id: 'dm2', productName: 'حذاء جلد كاجوال', variant: 'بني / 42', quantity: 1, unitCost: 180, source: 'warehouse', reason: 'خدوش في الجلد', date: today(6), status: 'written_off' },
  { id: 'dm3', productName: 'ساعة يد أوتوماتيك', variant: 'ذهبي', quantity: 1, unitCost: 185, source: 'shipping', orderNumber: 'OR-10438', reason: 'فقدتها شركة الشحن', date: today(12), status: 'claimed' },
  { id: 'dm4', productName: 'نظارة شمسية بولارايزد', variant: 'أسود', quantity: 2, unitCost: 350, source: 'shipping', orderNumber: 'OR-10437', reason: 'الشحنة مفقودة لدى أرامكس، وطُلب التعويض', date: today(4), status: 'pending' },
  { id: 'dm5', productName: 'طقم كتان كاجوال', variant: 'بيج / M', quantity: 1, unitCost: 260, source: 'warehouse', reason: 'بقعة صغيرة أُزيلت بالتنظيف', date: today(15), status: 'repaired' },
  { id: 'dm6', productName: 'شنطة يد حريمي', variant: 'أسود', quantity: 3, unitCost: 360, source: 'warehouse', reason: 'عيب في السوستة من المصنع', date: today(9), status: 'to_supplier' },
]

/** Damaged goods for this session. Replace with API data when the backend is connected. */
export const damagedStore = createCollection<DamagedItem>(INITIAL)

/** Damaged goods on the API (`/admin/damaged`). */
export const remoteDamaged = { store: damagedStore, path: '/damaged' }

type DamagedInput = Omit<DamagedItem, 'id' | 'date'>

/** Saves a new damaged record or changes one; returns the error message, or undefined when saved. */
export const saveDamaged = (existingId: string | undefined, data: DamagedInput) =>
  saveRecord(remoteDamaged, existingId, data, () => {
    if (existingId) damagedStore.update(existingId, data)
    else damagedStore.add({ id: `dm_${Date.now()}`, date: new Date().toISOString().slice(0, 10), ...data })
  })

/** Records what happened to the damaged pieces. */
export const setDamageStatus = (id: string, status: DamageStatus) =>
  recordAction(remoteDamaged, 'PUT', `${id}/status`, { status }, () => damagedStore.update(id, { status }))

export const deleteDamaged = (ids: string[]) => deleteRecords(remoteDamaged, ids, () => damagedStore.remove(ids))
