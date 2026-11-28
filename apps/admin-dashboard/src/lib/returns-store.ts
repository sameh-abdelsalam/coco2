import { createCollection } from '@/lib/collection'
import { integrationsStore, type CostPolicy } from '@/lib/integrations-store'
import { ratesFor } from '@/lib/order-flow/payment-options'

/** Refused delivery, return of pieces, or exchange. */
export type ReturnType = 'refusal' | 'return' | 'exchange'

export const RETURN_TYPES: { id: ReturnType; label: string; hint: string }[] = [
  { id: 'refusal', label: 'رفض الاستلام', hint: 'المندوب وصل للعميل، والعميل رفض الطلب. يرجع الطلب كله.' },
  { id: 'return', label: 'مرتجع', hint: 'العميل استلم الطلب، ثم أرجع قطعة أو أكثر أو الطلب كله.' },
  { id: 'exchange', label: 'استبدال', hint: 'العميل يرجّع قطعة ويأخذ بدلها قطعة أخرى، والشحن ذهابًا وإيابًا.' },
]

/** Where the returned goods are. */
export type ReturnStatus = 'awaiting' | 'in_transit' | 'received' | 'closed'

export const RETURN_STATUSES: { id: ReturnStatus; label: string; color: string; solid: string }[] = [
  { id: 'awaiting', label: 'القطع ما زالت عند العميل', color: 'text-amber-600', solid: 'bg-amber-500' },
  { id: 'in_transit', label: 'القطع في الطريق إلى المخزن', color: 'text-sky-600', solid: 'bg-sky-600' },
  { id: 'received', label: 'القطع وصلت وفُحصت', color: 'text-indigo-600', solid: 'bg-indigo-600' },
  { id: 'closed', label: 'الحالة انتهت', color: 'text-[#15803D]', solid: 'bg-[#16A34A]' },
]

/** Where the customer's money stands for this case. */
export type MoneyStatus = 'none' | 'refund_pending' | 'refunded' | 'collect_pending' | 'collected' | 'carried_forward' | 'waived'

export const MONEY_STATUSES: { id: MoneyStatus; label: string; color: string; solid: string }[] = [
  { id: 'none', label: 'لا توجد مبالغ مستحقة', color: 'text-[#555555]', solid: 'bg-[#555555]' },
  { id: 'refund_pending', label: 'مبلغ مستحق للعميل', color: 'text-amber-600', solid: 'bg-amber-500' },
  { id: 'refunded', label: 'تم رد المبلغ للعميل', color: 'text-[#15803D]', solid: 'bg-[#16A34A]' },
  { id: 'collect_pending', label: 'مبلغ مستحق على العميل', color: 'text-rose-600', solid: 'bg-rose-600' },
  { id: 'collected', label: 'تم التحصيل من العميل', color: 'text-violet-600', solid: 'bg-violet-600' },
  { id: 'carried_forward', label: 'تُضاف على طلبه القادم', color: 'text-sky-600', solid: 'bg-sky-600' },
  { id: 'waived', label: 'تم التنازل عن المبلغ', color: 'text-[#737373]', solid: 'bg-[#737373]' },
]

/** good: back to the stock; damaged: in shipping or by the store; customer_damaged: the customer damaged it (a surcharge may apply). */
export type ItemCondition = 'good' | 'damaged' | 'customer_damaged'

export const CONDITION_LABELS: Record<ItemCondition, string> = {
  good: 'سليمة',
  damaged: 'تالفة من الشحن',
  customer_damaged: 'أتلفها العميل',
}

/** Damaged pieces go to the damaged goods page, whoever damaged them. */
export const isDamaged = (c: ItemCondition) => c !== 'good'

/** Who pays a shipping cost in a refusal, return or exchange. */
export type ShippingPayer = 'store' | 'customer' | 'half' | 'fixed'

export const SHIPPING_PAYERS: { id: ShippingPayer; label: string }[] = [
  { id: 'store', label: 'المتجر' },
  { id: 'customer', label: 'العميل' },
  { id: 'half', label: 'مناصفة' },
  { id: 'fixed', label: 'مبلغ محدد' },
]

/** The customer's part of a shipping cost for a payer choice (fixed uses the typed amount). */
export const payerShare = (payer: ShippingPayer, cost: number, fixed = 0) =>
  payer === 'store' ? 0 : payer === 'customer' ? cost : payer === 'half' ? Math.round(cost / 2) : fixed

/** The payer choice that matches a suggested share, so the window opens on the shipping policy. */
export const payerOf = (share: number, cost: number): ShippingPayer =>
  share <= 0 ? 'store' : share === cost ? 'customer' : share === Math.round(cost / 2) ? 'half' : 'fixed'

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
  /** The case number in the unified numbering (RT-1001), given by the API. */
  number?: string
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
  /** Extra amount on the customer for pieces they damaged (EGP). */
  surcharge?: number
  /** Tracking number of the return or exchange shipment with the carrier. */
  returnTracking?: string
  /** carried_forward: the order the amount was added to, once the customer ordered again. */
  carriedToOrder?: string
  /** True once the pieces arrived and were checked: good ones went back to the stock, damaged ones to damaged goods. */
  received?: boolean
  /** Replacement order created when an exchange is registered. */
  exchangeOrderId?: string
  exchangeOrderNumber?: string
}

export const itemsValue = (items: ReturnItem[]) => items.reduce((s, i) => s + i.unitPrice * i.quantity, 0)

/**
 * Net money between the store and the customer: positive means the store owes the
 * customer (refund), negative means the customer owes the store (collect).
 */
export const customerBalance = (c: Pick<ReturnCase, 'paidByCustomer' | 'customerShare' | 'surcharge'>) => c.paidByCustomer - c.customerShare - (c.surcharge ?? 0)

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
 * its return or exchange price for the governorate (or the area inside it), and its who-pays policy
 * (the store-fault policy when the fault is the store's).
 */
export const suggestShipping = (type: ReturnType, governorate: string, faultBy: 'customer' | 'store', area?: string) => {
  const method = integrationsStore.getAll().find((a) => a.kind === 'shipping' && a.installed && a.settings.isDefault)
  const rate = ratesFor(method?.id, governorate, area)
  const policies = method?.settings.policies
  const cost = (type === 'exchange' ? rate?.exchangePrice : rate?.returnPrice) ?? 0
  const storeFault = faultBy === 'store' && type !== 'refusal'
  const policy = storeFault ? policies?.storeFault ?? { rule: 'store' as const } : type === 'refusal' ? policies?.refusal : type === 'return' ? policies?.returns : policies?.exchange
  const customerShare = applyCostPolicy(policy, cost)
  return { cost, customerShare, methodName: method?.name }
}



/** Refusals, returns and exchanges, loaded from the API after sign-in. */
export const returnsStore = createCollection<ReturnCase>([])

/** Amounts customers owe from earlier cases, waiting to be added to their next order. */
export const carriedForPhone = (phone: string, normalize: (p: string) => string) =>
  returnsStore.getAll().filter((c) => c.moneyStatus === 'carried_forward' && !c.carriedToOrder && normalize(c.customerPhone) === normalize(phone))

/** Return cases on the API (`/admin/returns`). */
export const remoteReturns = { store: returnsStore, path: '/returns' }
