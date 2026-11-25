import { ordersStore } from '@/lib/orders-store'
import { changeOrder } from '@/lib/order-history'
import { collectionsStore } from '@/lib/collections-store'
import { returnsStore } from '@/lib/returns-store'
import { settingsStore } from '@/lib/settings-store'
import { formatMoney } from '@/lib/money'
import { getIntegrationName } from '@/lib/order-flow/payment-options'
import { moneySummary, newEntry } from '@/lib/order-flow/ledger'
import { checkAction, refundDue, type OrderActionId } from '@/lib/order-flow/rules'
import { holdStock, piecesText, releaseStock, stockShortages } from '@/lib/order-flow/stock'
import { deliveryLabel } from '@/components/orders/order-statuses'
import { startConfirmation } from '@/lib/order-flow/confirmation'
import { customersStore } from '@/lib/customers-store'
import { normalizePhone } from '@/lib/order-catalog'
import type { DeliveryStatusId, FullOrder, OrderEvent } from '@/types'

/**
 * The only place that moves an order between statuses or records money for it. Every function
 * checks the rules again, writes the activity log, and keeps the money ledger, the stock and the
 * collections page in step. Each returns an error message, or undefined when it succeeded.
 */

type Result = string | undefined

/** Who did it, and who approved it with the owner's PIN (employees). */
export interface Actor {
  name: string
  approvedBy?: string
  reason?: string
}

const flow = () => settingsStore.get('default')!.orderFlow
const today = () => new Date().toISOString().slice(0, 10)

function guard(id: string, action: OrderActionId): { order?: FullOrder; error?: string } {
  const order = ordersStore.get(id)
  if (!order) return { error: 'هذا الطلب غير موجود.' }
  const error = checkAction(order, action)
  return error ? { error } : { order }
}

/** Writes the change, then an approval line when an employee used the owner's PIN. */
function commit(o: FullOrder, patch: Partial<FullOrder>, kind: OrderEvent['kind'], text: string, actor: Actor) {
  changeOrder(o.id, patch, { kind, text: `${text}${actor.reason ? ` - السبب: ${actor.reason}` : ''} (${actor.name})` })
  if (actor.approvedBy) changeOrder(o.id, {}, { kind: 'approval', text: `وافق ${actor.approvedBy} على الإجراء بالرقم السري` })
}

/** The open cash-on-delivery line of an order in the collections page. */
const openCollection = (orderId: string) => collectionsStore.getAll().find((c) => c.orderId === orderId && c.status !== 'remitted')

const dropPendingCollection = (orderId: string) => {
  const c = openCollection(orderId)
  if (c && c.status === 'out_for_delivery') collectionsStore.remove([c.id])
}

/** Keeps the customer's delivery record (and so their delivery rate) in step with the order's outcome. */
function recordCustomerOutcome(o: FullOrder, outcome: 'delivered' | 'refused') {
  const phone = normalizePhone(o.customerPhone)
  const c = customersStore.getAll().find((x) => normalizePhone(x.phone) === phone)
  if (!c) return
  customersStore.update(c.id, outcome === 'delivered' ? { deliveredOrders: c.deliveredOrders + 1 } : { refusedOrders: c.refusedOrders + 1 })
}

/* ------------------------------ delivery ------------------------------ */

/** New -> confirmed. Holds the stock, unless the merchant confirms knowingly without it. */
export function confirmOrder(id: string, input: { allowShortage: boolean; channel?: NonNullable<FullOrder['confirmation']>['channel'] }, actor: Actor): Result {
  const { order, error } = guard(id, 'confirm')
  if (!order) return error
  const short = stockShortages(order.items ?? [])
  if (short.length && !input.allowShortage) return `المخزون لا يكفي: ${short.join('، ')}`
  if (!short.length) holdStock(order.items ?? [])
  const channel = input.channel ?? (order.confirmation?.channel === 'whatsapp' ? 'manual' : order.confirmation?.channel ?? 'manual')
  commit(order, { deliveryStatus: 'confirmed', stockHeld: !short.length, confirmation: { ...order.confirmation, channel, state: 'confirmed' } }, 'delivery', short.length ? 'تم تأكيد الطلب بدون حجز المخزون لعدم توفره' : 'تم تأكيد الطلب وحجز القطع من المخزون', actor)
}

export function startProcessing(id: string, actor: Actor): Result {
  const { order, error } = guard(id, 'process')
  if (!order) return error
  if (!order.stockHeld) {
    const short = stockShortages(order.items ?? [])
    if (short.length) return `لا يمكن التجهيز، المخزون لا يكفي: ${short.join('، ')}`
    holdStock(order.items ?? [])
  }
  commit(order, { deliveryStatus: 'processing', stockHeld: true }, 'delivery', 'بدأ تجهيز الطلب', actor)
}

/** Processing -> with courier: the carrier, the tracking number, and the cash line to collect. */
export function handToCourier(id: string, input: { carrier: string; carrierLabel: string; trackingNumber: string }, actor: Actor): Result {
  const { order, error } = guard(id, 'ship')
  if (!order) return error
  if (!input.carrier) return 'اختر شركة الشحن أو المندوب.'
  const due = moneySummary(order).dueOnDelivery
  dropPendingCollection(order.id)
  if (due > 0)
    collectionsStore.add({
      id: `co_${Date.now()}`,
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      holder: input.carrierLabel,
      holderType: input.carrier.startsWith('courier:') ? 'courier' : 'company',
      amount: due,
      fees: 0,
      status: 'out_for_delivery',
    })
  commit(
    order,
    { deliveryStatus: 'with_courier', carrier: input.carrier, carrierLabel: input.carrierLabel, trackingNumber: input.trackingNumber.trim() || order.trackingNumber },
    'delivery',
    `سُلّم الطلب إلى ${input.carrierLabel}${due > 0 ? `، والمطلوب تحصيله ${formatMoney(due)}` : '، ولا يوجد مبلغ للتحصيل'}`,
    actor,
  )
}

/** Delivered: records what the courier collected (less than due only with a reason). */
export function markDelivered(id: string, input: { collected: number; shortReason?: string }, actor: Actor): Result {
  const { order, error } = guard(id, 'deliver')
  if (!order) return error
  const due = moneySummary(order).dueOnDelivery
  if (input.collected < 0 || input.collected > due) return `المبلغ المحصّل يكون بين صفر و${formatMoney(due)}.`
  if (input.collected < due && !input.shortReason?.trim()) return 'اكتب سبب تحصيل مبلغ أقل من المطلوب.'
  const ledger = [...(order.ledger ?? [])]
  if (input.collected > 0) ledger.push(newEntry({ kind: 'cod_collected', amount: input.collected, channel: order.carrierLabel, by: actor.name, note: input.shortReason }))
  const c = openCollection(order.id)
  if (c) {
    if (input.collected > 0) collectionsStore.update(c.id, { status: 'held', amount: input.collected, collectedAt: today() })
    else collectionsStore.remove([c.id])
  }
  recordCustomerOutcome(order, 'delivered')
  // A lower amount is agreed with the customer, so it lowers the order total too.
  const total = input.collected < due ? order.total - (due - input.collected) : order.total
  commit(
    order,
    { deliveryStatus: 'delivered', ledger, total },
    'delivery',
    `تم التوصيل${input.collected > 0 ? ` وحصّل المندوب ${formatMoney(input.collected)}` : ''}${input.collected < due ? ` (أقل من المطلوب: ${input.shortReason})` : ''}`,
    actor,
  )
}

export function failAttempt(id: string, input: { reason: string }, actor: Actor): Result {
  const { order, error } = guard(id, 'fail_attempt')
  if (!order) return error
  if (!input.reason.trim()) return 'اختر سبب تعذّر التسليم.'
  const attempts = (order.deliveryAttempts ?? 0) + 1
  const max = flow().maxDeliveryAttempts
  commit(
    order,
    { deliveryStatus: 'delivery_failed', deliveryAttempts: attempts },
    'delivery',
    `تعذّر التسليم، المحاولة ${attempts} من ${max}: ${input.reason}${attempts >= max ? '. انتهت المحاولات، ويمكنك تسجيل رفض الاستلام' : ''}`,
    actor,
  )
}

export function retryDelivery(id: string, actor: Actor): Result {
  const { order, error } = guard(id, 'retry')
  if (!order) return error
  commit(order, { deliveryStatus: 'with_courier' }, 'delivery', `إعادة محاولة التوصيل (المحاولة ${(order.deliveryAttempts ?? 0) + 1})`, actor)
}

export function postpone(id: string, input: { until?: string; indefinite: boolean; reserve: boolean; reason: string }, actor: Actor): Result {
  const { order, error } = guard(id, 'postpone')
  if (!order) return error
  if (!input.indefinite && !input.until) return 'اختر تاريخ التأجيل أو اختر "لأجل غير مسمى".'
  if (!input.indefinite && input.until! < today()) return 'تاريخ التأجيل لا يكون في الماضي.'
  if (!input.reason.trim()) return 'اختر سبب التأجيل.'
  // Shipped pieces are with the carrier, so they stay reserved.
  const release = !input.reserve && order.stockHeld && order.deliveryStatus !== 'with_courier' && order.deliveryStatus !== 'delivery_failed'
  if (release) releaseStock(order.items ?? [])
  commit(
    order,
    {
      deliveryStatus: 'postponed',
      resumeStatus: order.deliveryStatus,
      postponedUntil: input.indefinite ? undefined : input.until,
      postponedIndefinitely: input.indefinite,
      stockHeld: release ? false : order.stockHeld,
    },
    'delivery',
    `تأجيل الطلب ${input.indefinite ? 'لأجل غير مسمى' : `حتى ${input.until}`}: ${input.reason}${release ? '، وأُعيدت القطع إلى المخزون' : order.stockHeld ? '، والقطع محجوزة' : ''}`,
    actor,
  )
}

/** Back to the status before postponing; holds the stock again when it was released. */
export function resumeOrder(id: string, actor: Actor): Result {
  const { order, error } = guard(id, 'resume')
  if (!order) return error
  const to: DeliveryStatusId = order.resumeStatus ?? 'confirmed'
  let stockHeld = order.stockHeld
  if (!stockHeld && to !== 'new') {
    const short = stockShortages(order.items ?? [])
    if (short.length) return `لا يمكن الاستئناف، المخزون لا يكفي: ${short.join('، ')}`
    holdStock(order.items ?? [])
    stockHeld = true
  }
  commit(order, { deliveryStatus: to, resumeStatus: undefined, postponedUntil: undefined, postponedIndefinitely: undefined, stockHeld }, 'delivery', `استئناف الطلب إلى «${deliveryLabel(to)}»`, actor)
}

export function cancelOrder(id: string, input: { reason: string }, actor: Actor): Result {
  const { order, error } = guard(id, 'cancel')
  if (!order) return error
  if (!input.reason.trim()) return 'اختر سبب الإلغاء.'
  if (order.stockHeld) releaseStock(order.items ?? [])
  dropPendingCollection(order.id)
  const owed = moneySummary(order).net
  commit(
    order,
    { deliveryStatus: 'cancelled_before_ship', stockHeld: false, transfer: order.transfer && order.transfer.state !== 'matched' ? undefined : order.transfer },
    'delivery',
    `أُلغي الطلب قبل الشحن: ${input.reason}${order.stockHeld ? '، وأُعيدت القطع إلى المخزون' : ''}${owed > 0 ? `. مستحق للعميل ${formatMoney(owed)}` : ''}`,
    actor,
  )
}

export function markLost(id: string, input: { note: string }, actor: Actor): Result {
  const { order, error } = guard(id, 'lost')
  if (!order) return error
  dropPendingCollection(order.id)
  commit(order, { deliveryStatus: 'lost' }, 'delivery', `سُجّلت الشحنة مفقودة أو تالفة لدى ${order.carrierLabel}${input.note.trim() ? `: ${input.note.trim()}` : ''}`, actor)
}

/** A closed order goes back to "new" (owner approval for employees). Stock is not touched until it is confirmed again. */
export function reopenOrder(id: string, actor: Actor): Result {
  const { order, error } = guard(id, 'reopen')
  if (!order) return error
  if (!actor.reason?.trim()) return 'اكتب سبب إعادة فتح الطلب.'
  commit(order, { deliveryStatus: 'new', deliveryAttempts: 0, resumeStatus: undefined }, 'delivery', 'أُعيد فتح الطلب', actor)
}

/** Status the order takes after a refusal, return or exchange case is saved (called by return-registration). */
export function applyReturnCase(orderId: string, type: 'refusal' | 'return' | 'exchange', allPieces: boolean, goodPieces: FullOrder['items'], actor: Actor) {
  const order = ordersStore.get(orderId)
  if (!order) return
  const status: DeliveryStatusId = type === 'refusal' ? 'delivery_refused' : type === 'exchange' ? 'exchanged' : allPieces ? 'full_return' : 'partial_return'
  if (type === 'refusal') {
    recordCustomerOutcome(order, 'refused')
    dropPendingCollection(order.id)
    if (order.stockHeld) releaseStock(order.items ?? [])
  } else if (goodPieces?.length) releaseStock(goodPieces)
  const back = type === 'refusal' ? order.items ?? [] : goodPieces ?? []
  commit(
    order,
    { deliveryStatus: status, stockHeld: type === 'refusal' ? false : order.stockHeld, resumeStatus: undefined },
    'stock',
    `أصبح الطلب «${deliveryLabel(status)}»${back.length ? `، وعادت إلى المخزون: ${piecesText(back)}` : ''}`,
    actor,
  )
}

/* ------------------------------ money ------------------------------ */

/** Records a wallet transfer by hand (late transfer, or a check the merchant made). */
export function confirmTransfer(id: string, input: { amount: number; reference: string }, actor: Actor): Result {
  const { order, error } = guard(id, 'confirm_transfer')
  if (!order) return error
  const missing = moneySummary(order).prepaidMissing
  if (!input.reference.trim()) return 'اكتب رقم العملية.'
  if (!(input.amount > 0)) return 'اكتب المبلغ الذي وصل.'
  if (input.amount > missing) return `المبلغ أكبر من المطلوب (${formatMoney(missing)}).`
  if ((order.ledger ?? []).some((e) => e.reference === input.reference.trim())) return 'رقم العملية هذا مسجّل من قبل.'
  const ledger = [...(order.ledger ?? []), newEntry({ kind: 'transfer', amount: input.amount, channel: order.transfer?.channel, reference: input.reference.trim(), by: actor.name })]
  const done = input.amount >= missing
  commit(
    order,
    { ledger, transfer: order.transfer ? { ...order.transfer, state: done ? 'matched' : order.transfer.state, reference: input.reference.trim() } : undefined },
    'money',
    `تأكيد تحويل ${formatMoney(input.amount)} يدويًا عبر ${getIntegrationName(order.transfer?.channel)}، رقم العملية ${input.reference.trim()}`,
    actor,
  )
  if (done) startConfirmation(order.id)
}

/** Sends the transfer reminder (by WhatsApp when connected) and starts a new waiting time. */
export function remindTransfer(id: string, actor: Actor): Result {
  const { order, error } = guard(id, 'remind_transfer')
  if (!order?.transfer) return error
  const deadline = new Date(Date.now() + flow().transferTimeoutMinutes * 60000).toISOString()
  commit(order, { transfer: { ...order.transfer, state: 'awaiting', deadline, failReason: undefined } }, 'message', `أُرسل تذكير بالتحويل للعميل، ومهلة جديدة ${flow().transferTimeoutMinutes} دقيقة`, actor)
}

export function switchToCod(id: string, actor: Actor): Result {
  const { order, error } = guard(id, 'switch_cod')
  if (!order) return error
  const transferred = moneySummary(order).transferred
  commit(
    order,
    { paymentPlan: transferred > 0 ? 'deposit' : 'cod', depositAmount: transferred > 0 ? transferred : undefined, paymentMethod: 'cod', paymentChannel: 'كاش', transfer: undefined },
    'money',
    `تحويل طريقة الدفع إلى الدفع عند الاستلام${transferred > 0 ? `، والمدفوع ${formatMoney(transferred)} يُحسب عربونًا` : ''}`,
    actor,
  )
}

/** Pays back everything the store owes the customer, in one go. */
export function refundCustomer(id: string, input: { channel: string; to: string; reference: string }, actor: Actor): Result {
  const { order, error } = guard(id, 'refund')
  if (!order) return error
  const amount = refundDue(order)
  if (!input.channel) return 'اختر طريقة الرد.'
  if (!input.to.trim()) return 'اكتب الرقم أو الحساب الذي رُدّ إليه المبلغ.'
  if (!input.reference.trim()) return 'اكتب رقم العملية أو الإيصال.'
  const ledger = [...(order.ledger ?? []), newEntry({ kind: 'refund', amount, channel: input.channel, reference: input.reference.trim(), by: actor.name, note: `إلى ${input.to.trim()}` })]
  returnsStore.getAll().filter((c) => c.orderId === order.id && c.moneyStatus === 'refund_pending').forEach((c) => returnsStore.update(c.id, { moneyStatus: 'refunded' }))
  commit(order, { ledger }, 'money', `رُدّ ${formatMoney(amount)} للعميل عبر ${input.channel} إلى ${input.to.trim()}، رقم العملية ${input.reference.trim()}`, actor)
}

export function recordCompensation(id: string, input: { amount: number; reference: string }, actor: Actor): Result {
  const { order, error } = guard(id, 'compensation')
  if (!order) return error
  if (!(input.amount > 0)) return 'اكتب مبلغ التعويض.'
  const ledger = [...(order.ledger ?? []), newEntry({ kind: 'compensation', amount: input.amount, reference: input.reference.trim() || undefined, by: actor.name })]
  commit(order, { ledger }, 'money', `وصل تعويض ${formatMoney(input.amount)} من ${order.carrierLabel}`, actor)
}

/** Called by the collections page for each order of a remittance. */
export function recordRemittance(orderId: string, input: { amount: number; fee: number; reference?: string }, actor: Actor) {
  const order = ordersStore.get(orderId)
  if (!order) return
  const ledger = [...(order.ledger ?? []), newEntry({ kind: 'remittance', amount: input.amount, fee: input.fee, reference: input.reference, by: actor.name })]
  commit(order, { ledger }, 'money', `ورّدت ${order.carrierLabel} ${formatMoney(input.amount - input.fee)} بعد خصم رسوم ${formatMoney(input.fee)}`, actor)
}

/* --------------------------- automatic matching --------------------------- */

/** Marks transfers that passed their waiting time as failed (runs every few seconds while the dashboard is open). */
export function expireTransfers(now = Date.now()) {
  for (const o of ordersStore.getAll()) {
    const t = o.transfer
    if (!t || t.state !== 'awaiting' || new Date(t.deadline).getTime() > now) continue
    if (moneySummary(o).prepaidMissing <= 0) continue
    changeOrder(o.id, { transfer: { ...t, state: 'failed', failReason: `لم يصل التحويل خلال ${flow().transferTimeoutMinutes} دقيقة` } }, {
      kind: 'money',
      text: `فشل الدفع: لم يصل التحويل خلال ${flow().transferTimeoutMinutes} دقيقة`,
    })
  }
}
