import { ordersStore } from '@/lib/orders-store'
import { changeOrder } from '@/lib/order-history'
import { productsStore } from '@/lib/products-store'
import { getPaymentStatus } from '@/lib/payment-status'
import { CURRENCY, formatMoney } from '@/lib/money'
import { RETURN_TYPES, itemsValue, saveReturnCase, type ReturnCase, type ReturnItem } from '@/lib/returns-store'
import type { FullOrder } from '@/types'

/** A replacement piece sent to the customer in an exchange (same product, new variant). */
export interface ReplacementItem {
  name: string
  variant?: string
  quantity: number
  unitPrice: number
}

const unitCostOf = (name: string, variant?: string) => {
  const p = productsStore.getAll().find((x) => x.name === name)
  const v = p?.variants.find((x) => x.name === variant) ?? p?.variants[0]
  return v?.costPrice ?? 0
}

/**
 * New order for the replacement pieces: same customer, address and carrier as the original.
 * The pieces are already paid by the returned ones; the customer pays only their shipping share.
 */
export function buildExchangeOrder(original: FullOrder, items: ReplacementItem[], customerShare: number): FullOrder {
  const now = new Date()
  const value = items.reduce((s, i) => s + i.unitPrice * i.quantity, 0)
  const paymentStatus = customerShare > 0 ? 'partially_paid' : 'paid'
  return {
    id: `ord_${now.getTime()}`,
    orderNumber: `#ORD-${String(now.getTime()).slice(-5)}`,
    date: now.toLocaleString('ar-EG'),
    source: original.source,
    sourceLabel: original.sourceLabel,
    sourceColor: original.sourceColor,
    customerName: original.customerName,
    customerPhone: original.customerPhone,
    customerAltPhone: original.customerAltPhone,
    customerCity: original.customerCity,
    customerGovernorate: original.customerGovernorate,
    customerAddress: original.customerAddress,
    customerHasWhatsApp: original.customerHasWhatsApp,
    deliverySuccessRate: original.deliverySuccessRate,
    items: items.map((i) => ({ ...i })),
    itemsCount: items.reduce((s, i) => s + i.quantity, 0),
    itemsSummary: items.map((i) => i.name).join(' + '),
    total: value + customerShare,
    currency: CURRENCY,
    paymentMethod: original.paymentMethod,
    paymentChannel: original.paymentChannel,
    paymentStatus,
    paymentStatusLabel: getPaymentStatus(paymentStatus).label,
    paidAmount: value,
    shippingFee: customerShare,
    deliveryStatus: 'processing',
    deliveryStatusLabel: 'قيد التجهيز',
    carrier: original.carrier,
    carrierLabel: original.carrierLabel,
    trackingNumber: '-',
    notes: `طلب استبدال للطلب ${original.orderNumber}`,
  }
}

const piecesText = (items: ReturnItem[]) => items.map((i) => `${i.quantity} ${i.name}`).join('، ')

/**
 * Saves a refusal, return or exchange. A new case writes a line in the original order's log;
 * a new exchange also creates the replacement order and links both orders in their logs.
 * Returns the replacement order, if one was created.
 */
export function registerReturnCase(c: ReturnCase, isNew: boolean, replacements: ReplacementItem[]): FullOrder | undefined {
  const original = c.orderId ? ordersStore.get(c.orderId) : undefined
  let created: FullOrder | undefined
  if (isNew && c.type === 'exchange' && original && replacements.length) {
    created = buildExchangeOrder(original, replacements, c.customerShare)
    ordersStore.add(created)
    c = { ...c, exchangeOrderId: created.id, exchangeOrderNumber: created.orderNumber }
  }
  saveReturnCase(c, isNew, unitCostOf)
  if (!isNew || !original) return created

  const label = RETURN_TYPES.find((t) => t.id === c.type)!.label
  changeOrder(original.id, {}, {
    kind: c.type === 'exchange' ? 'exchange' : 'return',
    text: `سُجّلت حالة ${label} (${piecesText(c.items)}) بقيمة ${formatMoney(itemsValue(c.items))}`,
  })
  if (created) {
    changeOrder(original.id, {}, { kind: 'exchange', text: `أُنشئ طلب الاستبدال ${created.orderNumber}` })
    changeOrder(created.id, {}, { kind: 'exchange', text: `طلب استبدال للطلب ${original.orderNumber}` })
  }
  return created
}
