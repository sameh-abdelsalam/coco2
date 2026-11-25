import { createCollection } from '@/lib/collection'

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
  { id: 'dm1', productName: 'عطر فرنسي رجالي', variant: '100 مل', quantity: 1, unitCost: 300, source: 'return', orderNumber: '#ORD-98244', returnId: 'rt2', reason: 'الزجاجة مكسورة عند الاستلام', date: today(2), status: 'pending' },
  { id: 'dm2', productName: 'حذاء جلد كاجوال', variant: 'بني / 42', quantity: 1, unitCost: 180, source: 'warehouse', reason: 'خدوش في الجلد', date: today(6), status: 'written_off' },
  { id: 'dm3', productName: 'نظارة شمسية بولارايزد', variant: 'أسود', quantity: 2, unitCost: 350, source: 'shipping', reason: 'كُسرت أثناء النقل', date: today(9), status: 'claimed' },
]

/** Damaged goods for this session. Replace with API data when the backend is connected. */
export const damagedStore = createCollection<DamagedItem>(INITIAL)
