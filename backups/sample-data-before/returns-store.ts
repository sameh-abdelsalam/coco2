import { createCollection } from '@/lib/collection'
import { damagedStore } from '@/lib/damaged-store'
import { integrationsStore, type CostPolicy } from '@/lib/integrations-store'

/** Refused delivery, return of pieces, or exchange. */
export type ReturnType = 'refusal' | 'return' | 'exchange'

export const RETURN_TYPES: { id: ReturnType; label: string; hint: string }[] = [
  { id: 'refusal', label: 'رفض استلام', hint: 'رفض العميل الطلب عندما وصل إليه المندوب.' },
  { id: 'return', label: 'مرتجع', hint: 'استلم العميل الطلب ثم أرجع قطعًا منه.' },
  { id: 'exchange', label: 'استبدال', hint: 'يستبدل العميل قطعًا بأخرى، والشحن ذهابًا وإيابًا.' },
]

/** Where the returned goods are. */
export type ReturnStatus = 'awaiting' | 'in_transit' | 'received' | 'closed'

export const RETURN_STATUSES: { id: ReturnStatus; label: string; color: string; solid: string }[] = [
  { id: 'awaiting', label: 'بانتظار الاستلام من العميل', color: 'text-amber-600', solid: 'bg-amber-500' },
  { id: 'in_transit', label: 'في الطريق إلى المخزن', color: 'text-sky-600', solid: 'bg-sky-600' },
  { id: 'received', label: 'وصل إلى المخزن', color: 'text-indigo-600', solid: 'bg-indigo-600' },
  { id: 'closed', label: 'مغلق', color: 'text-[#007E33]', solid: 'bg-[#00A844]' },
]

/** Where the customer's money stands for this case. */
export type MoneyStatus = 'none' | 'refund_pending' | 'refunded' | 'collect_pending' | 'collected'

export const MONEY_STATUSES: { id: MoneyStatus; label: string; color: string; solid: string }[] = [
  { id: 'none', label: 'لا توجد مبالغ', color: 'text-[#526174]', solid: 'bg-[#526174]' },
  { id: 'refund_pending', label: 'بانتظار رد المبلغ للعميل', color: 'text-amber-600', solid: 'bg-amber-500' },
  { id: 'refunded', label: 'تم رد المبلغ للعميل', color: 'text-[#007E33]', solid: 'bg-[#00A844]' },
  { id: 'collect_pending', label: 'بانتظار التحصيل من العميل', color: 'text-rose-600', solid: 'bg-rose-600' },
  { id: 'collected', label: 'تم التحصيل من العميل', color: 'text-violet-600', solid: 'bg-violet-600' },
]

export type ItemCondition = 'good' | 'damaged'

export interface ReturnItem {
  name: string
  variant?: string
  quantity: number
  unitPrice: number
  condition: ItemCondition
}

export interface ReturnCase {
  id: string
  type: ReturnType
  orderId?: string
  orderNumber: string
  customerName: string
  customerPhone: string
  governorate: string
  items: ReturnItem[]
  /** Store fault (wrong or defective item) makes returns and exchanges free for the customer. */
  faultBy: 'customer' | 'store'
  reason?: string
  /** What the return trip costs the store with the shipping company (EGP). */
  shippingCost: number
  /** The part of the shipping cost the customer pays (EGP). */
  customerShare: number
  /** Money already paid by the customer for the returned pieces (EGP). */
  paidByCustomer: number
  status: ReturnStatus
  moneyStatus: MoneyStatus
  /** ISO date. */
  date: string
  notes?: string
  /** Replacement order created when an exchange is registered. */
  exchangeOrderId?: string
  exchangeOrderNumber?: string
}

export const itemsValue = (items: ReturnItem[]) => items.reduce((s, i) => s + i.unitPrice * i.quantity, 0)

/**
 * Net money between the store and the customer: positive means the store owes the
 * customer (refund), negative means the customer owes the store (collect).
 */
export const customerBalance = (c: Pick<ReturnCase, 'paidByCustomer' | 'customerShare'>) => c.paidByCustomer - c.customerShare

/** Money status that matches the balance, used as the default when a case is registered. */
export const defaultMoneyStatus = (balance: number): MoneyStatus => (balance > 0 ? 'refund_pending' : balance < 0 ? 'collect_pending' : 'none')

/** Applies a who-pays rule to a shipping cost. */
export const applyCostPolicy = (policy: CostPolicy | undefined, cost: number) => {
  switch (policy?.rule ?? 'customer_full') {
    case 'store':
      return 0
    case 'customer_half':
      return Math.round(cost / 2)
    case 'customer_fixed':
      return policy?.fixedAmount ?? 0
    default:
      return cost
  }
}

/**
 * Shipping cost and customer share suggested from the default shipping method:
 * its return or exchange price for the governorate, and its who-pays policy.
 */
export const suggestShipping = (type: ReturnType, governorate: string, faultBy: 'customer' | 'store') => {
  const method = integrationsStore.getAll().find((a) => a.kind === 'shipping' && a.installed && a.settings.isDefault)
  const rate = method?.settings.rates?.[governorate]
  const policies = method?.settings.policies
  const cost = (type === 'exchange' ? rate?.exchangePrice : rate?.returnPrice) ?? 0
  const policy = type === 'refusal' ? policies?.refusal : type === 'return' ? policies?.returns : policies?.exchange
  const customerShare = faultBy === 'store' && type !== 'refusal' ? 0 : applyCostPolicy(policy, cost)
  return { cost, customerShare, methodName: method?.name }
}

const daysAgo = (n: number) => new Date(Date.now() - n * 86400_000).toISOString().slice(0, 10)

const INITIAL: ReturnCase[] = [
  {
    id: 'rt1', type: 'refusal', orderId: 'ord_106', orderNumber: '#ORD-98246', customerName: 'خالد الفضلي', customerPhone: '+966 53 111 2233', governorate: 'منطقة المدينة المنورة',
    items: [{ name: 'حقيبة ظهر ذكية', variant: 'رمادي', quantity: 1, unitPrice: 310, condition: 'good' }],
    faultBy: 'customer', reason: 'العميل لم يرد على المندوب ثم رفض الطلب', shippingCost: 45, customerShare: 45, paidByCustomer: 0,
    status: 'in_transit', moneyStatus: 'collect_pending', date: daysAgo(1),
  },
  {
    id: 'rt2', type: 'return', orderId: 'ord_104', orderNumber: '#ORD-98244', customerName: 'سارة الشريف', customerPhone: '+966 54 321 0987', governorate: 'المنطقة الشرقية',
    items: [{ name: 'عطر فرنسي رجالي', variant: '100 مل', quantity: 1, unitPrice: 520, condition: 'damaged' }],
    faultBy: 'store', reason: 'وصلت الزجاجة مكسورة', shippingCost: 50, customerShare: 0, paidByCustomer: 520,
    status: 'received', moneyStatus: 'refund_pending', date: daysAgo(2),
  },
  {
    id: 'rt3', type: 'exchange', orderId: 'ord_101', orderNumber: '#ORD-98241', customerName: 'طارق عبد الله', customerPhone: '+966 50 123 4567', governorate: 'منطقة الرياض',
    items: [{ name: 'طقم كتان كاجوال', variant: 'بيج / L', quantity: 1, unitPrice: 520, condition: 'good' }],
    faultBy: 'customer', reason: 'يريد مقاسًا أصغر', shippingCost: 90, customerShare: 45, paidByCustomer: 0,
    status: 'closed', moneyStatus: 'collected', date: daysAgo(5),
  },
]

/** Refusals, returns and exchanges for this session. Replace with API data when the backend is connected. */
export const returnsStore = createCollection<ReturnCase>(INITIAL)

/**
 * Saves a case. Damaged pieces are added to the damaged goods list once (on create),
 * linked to the order and the case.
 */
export const saveReturnCase = (c: ReturnCase, isNew: boolean, unitCostOf: (name: string, variant?: string) => number) => {
  if (isNew) {
    returnsStore.add(c)
    c.items
      .filter((i) => i.condition === 'damaged')
      .forEach((i, k) =>
        damagedStore.add({
          id: `dm_${Date.now()}_${k}`,
          productName: i.name,
          variant: i.variant,
          quantity: i.quantity,
          unitCost: unitCostOf(i.name, i.variant),
          source: 'return',
          orderNumber: c.orderNumber,
          returnId: c.id,
          reason: c.reason,
          date: c.date,
          status: 'pending',
        }),
      )
  } else {
    returnsStore.update(c.id, c)
  }
}
