import { ordersStore } from '@/lib/orders-store'
import { changeOrder } from '@/lib/order-history'
import { CURRENCY, formatMoney } from '@/lib/money'
import { RETURN_TYPES, customerBalance, defaultMoneyStatus, isDamaged, itemsValue, recordDamagedPieces, returnsStore, saveReturnCase, type ReturnCase, type ReturnItem, type ReturnStatus } from '@/lib/returns-store'
import { applyReturnCase, chargeCarrierAccount, returnPiecesToStock, type Actor } from '@/lib/order-flow/engine'
import { moneySummary, newEntry } from '@/lib/order-flow/ledger'
import { withDerived } from '@/lib/order-flow/derive'
import { holdStock, piecesText, stockShortages, unitCostOf } from '@/lib/order-flow/stock'
import type { FullOrder } from '@/types'
import { customersStore, findKnownCustomer } from '@/lib/customers-store'

/** A replacement piece sent to the customer in an exchange (any product and variant, at its own price). */
export interface ReplacementItem {
  name: string
  variant?: string
  quantity: number
  unitPrice: number
}


/**
 * New order for the replacement pieces: same customer, address and carrier as the original.
 * The returned pieces' value is a credit on it, so the courier collects only the price difference
 * (when the new pieces cost more), the customer's shipping share and any surcharge for pieces the
 * customer damaged. It starts confirmed with its
 * stock held when the stock allows it.
 */
export function buildExchangeOrder(original: FullOrder, items: ReplacementItem[], credit: number, customerShare: number, surcharge = 0, note = `طلب استبدال للطلب ${original.orderNumber}`): FullOrder {
  const now = new Date()
  const value = items.reduce((s, i) => s + i.unitPrice * i.quantity, 0)
  const total = value + customerShare + surcharge
  const usedCredit = Math.min(credit, total)
  const short = stockShortages(items)
  return withDerived({
    id: `ord_${now.getTime()}`,
    orderNumber: `OR-${String(now.getTime()).slice(-5)}`,
    date: now.toLocaleString('ar-EG-u-nu-latn'),
    source: original.source,
    channel: original.channel,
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
    total,
    currency: CURRENCY,
    paymentMethod: 'cod',
    paymentChannel: 'كاش',
    paymentPlan: 'deposit',
    depositAmount: usedCredit,
    ledger: usedCredit > 0 ? [newEntry({ kind: 'credit', amount: usedCredit, note: `قيمة القطع المرتجعة من الطلب ${original.orderNumber}` })] : [],
    paymentStatus: 'unpaid',
    paymentStatusLabel: '',
    shippingFee: customerShare,
    deliveryStatus: short.length ? 'new' : 'confirmed',
    deliveryStatusLabel: '',
    confirmation: { state: short.length ? 'manual' : 'confirmed', channel: 'manual' },
    stockHeld: !short.length,
    carrier: original.carrier,
    carrierLabel: original.carrierLabel,
    trackingNumber: '-',
    notes: note,
  })
}

/**
 * Saves a refusal, return or exchange. A new case moves the original order to its new status
 * (refused, partial or full return, exchanged), puts good pieces back into the stock, and writes
 * the case in the order's log. A new exchange also creates the replacement order and links both.
 * Returns the replacement order, if one was created.
 */
export function registerReturnCase(c: ReturnCase, isNew: boolean, replacements: ReplacementItem[], actor: Actor): FullOrder | undefined {
  const original = c.orderId ? ordersStore.get(c.orderId) : undefined
  let created: FullOrder | undefined
  if (isNew && c.type === 'exchange' && original && replacements.length) {
    created = buildExchangeOrder(original, replacements, itemsValue(c.items), c.customerShare, c.surcharge ?? 0)
    if (created.stockHeld) holdStock(created.items ?? [])
    ordersStore.add(created)
    c = { ...c, exchangeOrderId: created.id, exchangeOrderNumber: created.orderNumber }
  }
  saveReturnCase(c, isNew)
  // Pieces registered as already here are checked now; otherwise when they arrive.
  if ((c.status === 'received' || c.status === 'closed') && !c.received) receiveReturnCase(c.id, c.items, c.surcharge, actor, c.status)
  if (!isNew || !original) return created

  // Returns and exchanges count on the customer record, next to delivered and refused orders.
  if (c.type !== 'refusal') {
    const cu = findKnownCustomer(original.customerPhone)
    if (cu) customersStore.update(cu.id, { returnedOrders: (cu.returnedOrders ?? 0) + 1 })
  }
  const label = RETURN_TYPES.find((t) => t.id === c.type)!.label
  // The return or exchange trip is paid to the carrier like any shipment (prepaid balance or invoice).
  const billed = chargeCarrierAccount(original.carrier, c.shippingCost)
  changeOrder(original.id, {}, {
    kind: c.type === 'exchange' ? 'exchange' : 'return',
    text: `سُجّلت حالة ${label} (${piecesText(c.items)}) بقيمة ${formatMoney(itemsValue(c.items))}${billed} (${actor.name})`,
  })
  const ordered = (original.items ?? []).reduce((s, i) => s + i.quantity, 0)
  const returned = returnedQuantities(original.id).total
  applyReturnCase(original.id, c.type, c.type === 'refusal' || returned >= ordered, actor)
  if (created) {
    changeOrder(original.id, {}, { kind: 'exchange', text: `أُنشئ طلب الاستبدال ${created.orderNumber}` })
    changeOrder(created.id, {}, { kind: 'exchange', text: `طلب استبدال للطلب ${original.orderNumber}${created.stockHeld ? '، وحُجزت القطع البديلة' : '، والمخزون لا يكفي فيحتاج تأكيدًا'}` })
  }
  return created
}

/**
 * A lost or damaged shipment the customer had paid for: a new order with the same pieces (taken
 * from the stock again), linked to the original, with what the customer paid as credit.
 */
export function resendLostOrder(orderId: string, actor: Actor): FullOrder | undefined {
  const original = ordersStore.get(orderId)
  if (!original || original.deliveryStatus !== 'lost') return undefined
  const paid = Math.max(moneySummary(original).net, 0)
  const items = (original.items ?? []).map(({ name, variant, quantity, unitPrice }) => ({ name, variant, quantity, unitPrice }))
  const created = buildExchangeOrder(original, items, paid, 0, 0, `إعادة إرسال للطلب ${original.orderNumber} بعد فقد الشحنة`)
  if (created.stockHeld) holdStock(created.items ?? [])
  ordersStore.add(created)
  changeOrder(original.id, { lost: original.lost && { ...original.lost, resendOrderId: created.id } }, { kind: 'delivery', text: `أُنشئ طلب إعادة الإرسال ${created.orderNumber} (${actor.name})` })
  changeOrder(created.id, {}, { kind: 'delivery', text: `إعادة إرسال للطلب ${original.orderNumber}${created.stockHeld ? '، وحُجزت القطع' : '، والمخزون لا يكفي فيحتاج تأكيدًا'}` })
  return created
}

/** Pieces of an order already sent back in its return and exchange cases (to never return a piece twice). */
export function returnedQuantities(orderId: string, exceptCaseId?: string) {
  const byPiece = new Map<string, number>()
  let total = 0
  for (const c of returnsStore.getAll()) {
    if (c.orderId !== orderId || c.id === exceptCaseId || c.type === 'refusal') continue
    for (const i of c.items) {
      const key = `${i.name}|${i.variant ?? ''}`
      byPiece.set(key, (byPiece.get(key) ?? 0) + i.quantity)
      total += i.quantity
    }
  }
  return { byPiece, total }
}

/**
 * The pieces of a case arrived and were checked: each piece's final condition, an optional
 * surcharge for pieces the customer damaged, good pieces back to the stock, damaged ones to the
 * damaged goods page, and the money status follows the new balance unless it was already settled.
 */
export function receiveReturnCase(caseId: string, items: ReturnItem[], surcharge: number | undefined, actor: Actor, status: ReturnStatus = 'received') {
  const c = returnsStore.get(caseId)
  if (!c || c.received) return
  const extra = items.some((i) => i.condition === 'customer_damaged') ? surcharge || undefined : undefined
  const next: ReturnCase = { ...c, items, surcharge: extra, status, received: true }
  const settled = c.moneyStatus === 'refunded' || c.moneyStatus === 'collected'
  next.moneyStatus = settled ? c.moneyStatus : defaultMoneyStatus(customerBalance(next))
  returnsStore.update(c.id, next)
  recordDamagedPieces(next, unitCostOf)
  const good = items.filter((i) => i.condition === 'good').map(({ name, variant, quantity, unitPrice }) => ({ name, variant, quantity, unitPrice }))
  const damaged = items.filter((i) => isDamaged(i.condition))
  returnPiecesToStock(
    c.orderId,
    good,
    c.type === 'refusal',
    `وصلت القطع المرتجعة وفُحصت${good.length ? `: رجعت إلى المخزون ${piecesText(good)}` : ''}${damaged.length ? `، وسُجّلت تالفة ${piecesText(damaged)}` : ''}${extra ? `، ومبلغ إضافي على العميل ${formatMoney(extra)}` : ''}`,
    actor,
  )
}
