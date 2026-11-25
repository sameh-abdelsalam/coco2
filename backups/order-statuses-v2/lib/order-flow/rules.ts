import { formatMoney } from '@/lib/money'
import { customerBalance, returnsStore } from '@/lib/returns-store'
import { moneySummary } from '@/lib/order-flow/ledger'
import { CONFIRMATION_LABELS, CONFIRMATION_NEEDS_MERCHANT, canUseWhatsApp } from '@/lib/order-flow/confirmation'
import type { DeliveryStatusId, FullOrder } from '@/types'

/**
 * Every rule of the order flow lives here: which action is offered in which status, what blocks
 * it, and which actions need the owner's approval. Screens only show what this file allows, and
 * the engine checks the same rules again before changing anything.
 */

/** The shipment has left the store (from "with courier" on). */
const SHIPPED: DeliveryStatusId[] = ['with_courier', 'delivery_failed', 'delivered', 'delivery_refused', 'partial_return', 'full_return', 'exchanged', 'lost']
/** Closed orders: going back needs a reason and the owner's approval. */
export const FINAL_STATUSES: DeliveryStatusId[] = ['cancelled_before_ship', 'delivery_refused', 'full_return', 'exchanged', 'lost']

export const isShipped = (o: FullOrder) => SHIPPED.includes(o.deliveryStatus) || (o.deliveryStatus === 'postponed' && !!o.resumeStatus && SHIPPED.includes(o.resumeStatus))

export type OrderActionId =
  | 'confirm'
  | 'send_confirmation'
  | 'process'
  | 'ship'
  | 'deliver'
  | 'fail_attempt'
  | 'retry'
  | 'postpone'
  | 'resume'
  | 'cancel'
  | 'refuse'
  | 'return'
  | 'exchange'
  | 'lost'
  | 'reopen'
  | 'confirm_transfer'
  | 'remind_transfer'
  | 'switch_cod'
  | 'refund'
  | 'compensation'

export interface ActionRule {
  id: OrderActionId
  label: string
  group: 'delivery' | 'money'
  tone: 'primary' | 'normal' | 'danger'
  /** Statuses the action is offered in (money actions use `when` only). */
  from?: DeliveryStatusId[]
  when?: (o: FullOrder) => boolean
  /** Why the action cannot run right now, shown on the disabled button. */
  blocked?: (o: FullOrder) => string | undefined
  /** Employees need the owner's PIN for this action. */
  needsPin?: boolean
}

const waitingTransfer = (o: FullOrder) => {
  const m = moneySummary(o)
  return m.prepaidMissing > 0 ? `لم يصل التحويل بعد (المطلوب ${formatMoney(m.prepaidMissing)})` : undefined
}

/** Money the store still owes the customer: a cancelled paid order, or open return cases. */
export function refundDue(o: FullOrder) {
  const m = moneySummary(o)
  if (o.deliveryStatus === 'cancelled_before_ship') return Math.max(m.net, 0)
  const cases = returnsStore.getAll().filter((c) => c.orderId === o.id && c.moneyStatus === 'refund_pending')
  return Math.min(cases.reduce((s, c) => s + Math.max(customerBalance(c), 0), 0), Math.max(m.net, 0))
}

export const ACTION_RULES: ActionRule[] = [
  { id: 'confirm', label: 'تأكيد الطلب', group: 'delivery', tone: 'primary', from: ['new'], blocked: waitingTransfer },
  {
    id: 'send_confirmation',
    label: 'إرسال رسالة التأكيد عبر واتساب',
    group: 'delivery',
    tone: 'normal',
    from: ['new'],
    when: (o) => canUseWhatsApp(o) && moneySummary(o).prepaidMissing === 0 && o.confirmation?.state !== 'waiting_reply',
  },
  { id: 'process', label: 'بدء التجهيز', group: 'delivery', tone: 'primary', from: ['confirmed'], blocked: waitingTransfer },
  { id: 'ship', label: 'تسليم للمندوب', group: 'delivery', tone: 'primary', from: ['processing'], blocked: waitingTransfer },
  { id: 'deliver', label: 'تم التوصيل', group: 'delivery', tone: 'primary', from: ['with_courier', 'delivery_failed'] },
  { id: 'fail_attempt', label: 'تعذّر التسليم', group: 'delivery', tone: 'normal', from: ['with_courier', 'delivery_failed'] },
  { id: 'retry', label: 'إعادة المحاولة', group: 'delivery', tone: 'normal', from: ['delivery_failed'] },
  { id: 'postpone', label: 'تأجيل', group: 'delivery', tone: 'normal', from: ['new', 'confirmed', 'processing', 'with_courier', 'delivery_failed'] },
  { id: 'resume', label: 'استئناف الطلب', group: 'delivery', tone: 'primary', from: ['postponed'] },
  { id: 'cancel', label: 'إلغاء الطلب', group: 'delivery', tone: 'danger', from: ['new', 'confirmed', 'processing', 'postponed'], when: (o) => !isShipped(o) },
  { id: 'refuse', label: 'رفض الاستلام', group: 'delivery', tone: 'danger', from: ['with_courier', 'delivery_failed', 'postponed'], when: isShipped },
  { id: 'return', label: 'تسجيل مرتجع', group: 'delivery', tone: 'normal', from: ['delivered', 'partial_return'] },
  { id: 'exchange', label: 'تسجيل استبدال', group: 'delivery', tone: 'normal', from: ['delivered', 'partial_return'] },
  { id: 'lost', label: 'الشحنة مفقودة أو تالفة', group: 'delivery', tone: 'danger', from: ['with_courier', 'delivery_failed'] },
  { id: 'reopen', label: 'إعادة فتح الطلب', group: 'delivery', tone: 'normal', from: FINAL_STATUSES, needsPin: true },
  {
    id: 'confirm_transfer',
    label: 'تأكيد التحويل يدويًا',
    group: 'money',
    tone: 'primary',
    when: (o) => moneySummary(o).prepaidMissing > 0 && !!o.transfer && !['cancelled_before_ship'].includes(o.deliveryStatus),
  },
  {
    id: 'remind_transfer',
    label: 'تذكير العميل بالتحويل',
    group: 'money',
    tone: 'normal',
    when: (o) => moneySummary(o).prepaidMissing > 0 && (o.transfer?.state === 'failed' || o.transfer?.state === 'awaiting') && o.customerHasWhatsApp !== false,
  },
  {
    id: 'switch_cod',
    label: 'تحويله إلى دفع عند الاستلام',
    group: 'money',
    tone: 'normal',
    when: (o) => moneySummary(o).prepaidMissing > 0 && !!o.transfer && !isShipped(o) && o.deliveryStatus !== 'cancelled_before_ship',
  },
  { id: 'refund', label: 'رد الفلوس للعميل', group: 'money', tone: 'primary', when: (o) => refundDue(o) > 0, needsPin: true },
  { id: 'compensation', label: 'تسجيل تعويض شركة الشحن', group: 'money', tone: 'normal', when: (o) => o.deliveryStatus === 'lost' },
]

export const ruleOf = (id: OrderActionId) => ACTION_RULES.find((r) => r.id === id)!

/** Actions offered for an order now, each with the reason it is blocked (if any). */
export function availableActions(o: FullOrder, group?: ActionRule['group']) {
  return ACTION_RULES.filter((r) => (!group || r.group === group) && (!r.from || r.from.includes(o.deliveryStatus)) && (!r.when || r.when(o))).map((rule) => ({
    rule,
    blocked: rule.blocked?.(o),
  }))
}

/** Checks one action again right before it runs; returns the error to show, if any. */
export function checkAction(o: FullOrder, id: OrderActionId): string | undefined {
  const found = availableActions(o).find((a) => a.rule.id === id)
  if (!found) return 'هذا الإجراء غير متاح في حالة الطلب الحالية.'
  return found.blocked
}

/** Why an order waits for the merchant, or undefined. Drives the "needs action" tab and the sidebar counter. */
export function needsActionReason(o: FullOrder): string | undefined {
  if (o.paymentStatus === 'payment_issue') return 'فشل الدفع'
  if (o.deliveryStatus === 'new' && moneySummary(o).prepaidMissing === 0) {
    const c = o.confirmation?.state ?? 'manual'
    if (CONFIRMATION_NEEDS_MERCHANT.includes(c)) return CONFIRMATION_LABELS[c]
  }
  if (o.deliveryStatus === 'delivery_failed') return `تعذّر التسليم (المحاولة ${o.deliveryAttempts ?? 1})`
  if (o.deliveryStatus === 'postponed' && !o.postponedIndefinitely && o.postponedUntil && o.postponedUntil <= new Date().toISOString().slice(0, 10)) return 'حان موعد التأجيل'
  if (refundDue(o) > 0) return 'مبلغ مستحق للعميل'
  if (o.deliveryStatus === 'lost' && moneySummary(o).compensation === 0) return 'بانتظار تعويض الشحنة'
  return undefined
}

/** Orders that wait for the customer's wallet transfer. */
export const waitsForTransfer = (o: FullOrder) => o.paymentStatus === 'awaiting_transfer' || o.paymentStatus === 'awaiting_confirmation'
