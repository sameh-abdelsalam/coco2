import { ordersStore } from '@/lib/orders-store'
import { changeOrder } from '@/lib/order-history'
import { settingsStore } from '@/lib/settings-store'
import { WHATSAPP_CONNECTED } from '@/lib/abandoned-carts-store'
import { formatMoney } from '@/lib/money'
import { moneySummary } from '@/lib/order-flow/ledger'
import { cancelOrder, confirmOrder } from '@/lib/order-flow/engine'
import type { ConfirmationState, FullOrder } from '@/types'
import { notify } from '@/lib/notify'

/**
 * Confirming new orders with the customer, following the rules in Settings > Order confirmation:
 * trusted customers are confirmed at once, otherwise a WhatsApp message asks the customer to
 * confirm, change or cancel; no reply after the reply time needs the merchant, and an optional
 * auto cancel closes orders that were never confirmed. Orders at or above the call amount need a
 * phone call even after the customer confirms. Orders paid by wallet start only after the
 * transfer is confirmed.
 */

export const CONFIRMATION_LABELS: Record<ConfirmationState, string> = {
  manual: 'بانتظار تأكيدك',
  sending: 'جارٍ الإرسال عبر واتساب',
  waiting_reply: 'بانتظار رد العميل على واتساب',
  no_reply: 'لم يرد العميل',
  change_requested: 'العميل طلب تعديلًا',
  declined: 'العميل طلب الإلغاء',
  send_failed: 'تعذّر الإرسال عبر واتساب',
  call_needed: 'يحتاج اتصالًا هاتفيًا',
  confirmed: 'تم التأكيد',
}

/** States where the merchant has to do something. */
export const CONFIRMATION_NEEDS_MERCHANT: ConfirmationState[] = ['manual', 'no_reply', 'change_requested', 'declined', 'send_failed', 'call_needed']

const rules = () => settingsStore.get('default')!.confirmation
const SYSTEM = { name: 'النظام' }

/** WhatsApp messages can be sent for this order now. */
export const canUseWhatsApp = (o: FullOrder) => WHATSAPP_CONNECTED && rules().whatsappEnabled && o.customerHasWhatsApp !== false

const set = (o: FullOrder, state: ConfirmationState, text: string, extra: Partial<NonNullable<FullOrder['confirmation']>> = {}) =>
  changeOrder(o.id, { confirmation: { channel: o.confirmation?.channel ?? 'manual', ...o.confirmation, ...extra, state } }, { kind: 'message', text })

/** Starts confirming a new order (after it is created, or once its transfer is confirmed). */
export function startConfirmation(orderId: string) {
  const o = ordersStore.get(orderId)
  if (!o || o.deliveryStatus !== 'new' || o.confirmation?.state === 'confirmed') return
  if (moneySummary(o).prepaidMissing > 0) return
  const r = rules()
  const callNeeded = !!r.callAbove && o.total >= r.callAbove
  if (r.trustedRate !== undefined && o.deliverySuccessRate >= r.trustedRate && !callNeeded) {
    confirmOrder(o.id, { allowShortage: false, channel: 'trusted' }, { name: `تأكيد تلقائي، نسبة استلام العميل ${o.deliverySuccessRate}%` })
    if (ordersStore.get(o.id)?.deliveryStatus === 'confirmed') return
  }
  if (canUseWhatsApp(o) && r.autoSend) return sendConfirmation(o.id)
  set(o, 'manual', canUseWhatsApp(o) ? 'الطلب بانتظار إرسال رسالة التأكيد من صفحة الطلب' : 'الطلب بانتظار تأكيدك بالهاتف', { channel: 'manual' })
}

/** Sends (or sends again) the WhatsApp confirmation message. */
export function sendConfirmation(orderId: string) {
  const o = ordersStore.get(orderId)
  if (!o || o.deliveryStatus !== 'new') return
  if (!canUseWhatsApp(o)) return set(o, 'send_failed', 'تعذّر إرسال رسالة التأكيد: واتساب غير مربوط أو الرقم ليس عليه واتساب', { channel: 'whatsapp' })
  set(o, 'waiting_reply', `أُرسلت رسالة التأكيد عبر واتساب، ومهلة الرد ${rules().replyHours} ساعة`, { channel: 'whatsapp', sentAt: new Date().toISOString() })
}

/** The customer's answer to the WhatsApp message (arrives from WhatsApp once the backend exists). */
export function customerReply(orderId: string, reply: 'confirm' | 'change' | 'cancel' | 'stop', note?: string) {
  const o = ordersStore.get(orderId)
  if (!o || o.deliveryStatus !== 'new') return
  if (reply === 'confirm') {
    const r = rules()
    if (r.callAbove && o.total >= r.callAbove) return set(o, 'call_needed', `أكد العميل عبر واتساب، والطلب ${formatMoney(o.total)} يحتاج اتصالًا هاتفيًا أيضًا`)
    const error = confirmOrder(o.id, { allowShortage: false, channel: 'whatsapp' }, { name: 'العميل عبر واتساب' })
    if (error) {
      set(o, 'manual', `أكد العميل عبر واتساب، لكن ${error}`)
      notify.warning('أكد العميل، والطلب يحتاج إجراء', { description: `${o.orderNumber}: ${error}` })
    } else notify.success('تم التأكيد تلقائيًا عبر واتساب', { description: o.orderNumber, group: 'wa-confirmed' })
    return
  }
  if (reply === 'change') notify.warning('العميل طلب تعديل الطلب', { description: `${o.orderNumber}${note ? `: ${note}` : ''}` })
  if (reply === 'change') return set(o, 'change_requested', `طلب العميل تعديلًا عبر واتساب${note ? `: ${note}` : ''}`, { customerNote: note })
  if (reply === 'cancel') {
    // The customer's own answer cancels the order automatically; if that fails the merchant decides.
    const error = cancelOrder(o.id, { reason: 'طلب العميل الإلغاء عبر واتساب', by: 'auto' }, { name: 'العميل عبر واتساب' })
    notify.info('ألغى العميل الطلب عبر واتساب', { description: o.orderNumber, group: 'wa-cancelled' })
    if (error) set(o, 'declined', `طلب العميل إلغاء الطلب عبر واتساب، لكن ${error}`)
    return
  }
  set(o, 'manual', 'طلب العميل إيقاف الرسائل، فلن تُرسل له رسائل أخرى')
}

/** No reply after the reply time, and the optional auto cancel (runs every few seconds). */
export function expireConfirmations(now = Date.now()) {
  const r = rules()
  for (const o of ordersStore.getAll()) {
    const c = o.confirmation
    if (o.deliveryStatus !== 'new' || !c?.sentAt) continue
    const hours = (now - new Date(c.sentAt).getTime()) / 3600000
    if (r.autoCancelHours > 0 && hours >= r.autoCancelHours && CONFIRMATION_NEEDS_MERCHANT.concat('waiting_reply').includes(c.state)) {
      cancelOrder(o.id, { reason: `لم يؤكد العميل خلال ${r.autoCancelHours} ساعة (إلغاء تلقائي)`, by: 'auto' }, SYSTEM)
      continue
    }
    if (c.state === 'waiting_reply' && hours >= r.replyHours) {
      set(o, 'no_reply', `فشل التأكيد التلقائي: لم يرد العميل خلال ${r.replyHours} ساعة`)
      notify.warning('فشل التأكيد التلقائي', { description: `${o.orderNumber}: لم يرد العميل خلال ${r.replyHours} ساعة`, group: 'wa-no-reply' })
    }
  }
}
