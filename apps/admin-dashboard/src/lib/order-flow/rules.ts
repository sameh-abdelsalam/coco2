import { canStep } from '@/lib/permissions';
import type { DeliveryStatusId, FullOrder } from '@/types';

/**
 * The order flow's rules run on the server only (`services/api/internal/orders/rules.go`): which
 * step is offered in which status, what blocks it, which needs a manager's approval and why an
 * order needs action. Every order the API returns carries the answer (`actions`, `refundDue`,
 * `needsActionReason`); this file only reads it and keeps the labels, tones and messages
 * (plan PLAN_server_calculations_2026-11-30, phase 3).
 */

/** The shipment has left the store (from "shipped" on): products can no longer be edited. */
const SHIPPED: DeliveryStatusId[] = ['shipped', 'delivered', 'delivery_refused', 'partial_return', 'full_return', 'exchanged', 'lost'];

export const isShipped = (o: FullOrder) => SHIPPED.includes(o.deliveryStatus);

export type OrderActionId =
  | 'confirm'
  | 'send_confirmation'
  | 'process'
  | 'ship'
  | 'deliver'
  | 'cancel'
  | 'refuse'
  | 'return'
  | 'exchange'
  | 'lost'
  | 'reopen'
  | 'confirm_transfer'
  | 'remind_transfer'
  | 'switch_cod'
  | 'request_prepay'
  | 'refund'
  | 'compensation'
  | 'release'
  | 'mark_fake'
  | 'drop_duplicate';

export interface ActionRule {
  id: OrderActionId;
  label: string;
  group: 'delivery' | 'money';
  tone: 'primary' | 'normal' | 'danger';
  /** A team member needs a manager's code for this step. */
  needsPin?: boolean;
}

/** How each step is named and drawn (the server sends the same with each allowed step). */
const ACTION_RULES: Record<OrderActionId, ActionRule> = {
  confirm: { id: 'confirm', label: 'تأكيد الطلب', group: 'delivery', tone: 'primary' },
  send_confirmation: { id: 'send_confirmation', label: 'إرسال رسالة التأكيد عبر واتساب', group: 'delivery', tone: 'normal' },
  process: { id: 'process', label: 'بدء التجهيز', group: 'delivery', tone: 'primary' },
  ship: { id: 'ship', label: 'تسليم لشركة الشحن', group: 'delivery', tone: 'primary' },
  deliver: { id: 'deliver', label: 'تم التوصيل', group: 'delivery', tone: 'primary' },
  cancel: { id: 'cancel', label: 'إلغاء الطلب', group: 'delivery', tone: 'danger' },
  refuse: { id: 'refuse', label: 'تم الرفض', group: 'delivery', tone: 'danger' },
  return: { id: 'return', label: 'تسجيل مرتجع', group: 'delivery', tone: 'normal' },
  exchange: { id: 'exchange', label: 'تسجيل استبدال', group: 'delivery', tone: 'normal' },
  lost: { id: 'lost', label: 'الشحنة مفقودة أو تالفة', group: 'delivery', tone: 'danger' },
  reopen: { id: 'reopen', label: 'إعادة فتح الطلب', group: 'delivery', tone: 'normal', needsPin: true },
  confirm_transfer: { id: 'confirm_transfer', label: 'تأكيد التحويل يدويًا', group: 'money', tone: 'primary' },
  remind_transfer: { id: 'remind_transfer', label: 'تذكير العميل بالتحويل', group: 'money', tone: 'normal' },
  switch_cod: { id: 'switch_cod', label: 'تحويله إلى دفع عند الاستلام', group: 'money', tone: 'normal' },
  request_prepay: { id: 'request_prepay', label: 'تسجيل عربون', group: 'money', tone: 'normal' },
  refund: { id: 'refund', label: 'رد المبلغ للعميل', group: 'money', tone: 'primary', needsPin: true },
  compensation: { id: 'compensation', label: 'تسجيل تعويض شركة الشحن', group: 'money', tone: 'normal' },
  release: { id: 'release', label: 'طلب سليم', group: 'delivery', tone: 'primary' },
  mark_fake: { id: 'mark_fake', label: 'طلب وهمي', group: 'delivery', tone: 'danger' },
  drop_duplicate: { id: 'drop_duplicate', label: 'إلغاء المكرر', group: 'delivery', tone: 'danger' },
};

export const ruleOf = (id: OrderActionId) => ACTION_RULES[id];

/** The steps the server allows for an order now and this member may take, each with the reason it is blocked (if any). */
export function availableActions(o: FullOrder, group?: ActionRule['group']) {
  return (o.actions ?? [])
    .filter((a) => a.id in ACTION_RULES && (!group || a.group === group) && canStep(a.id))
    .map((a) => ({ rule: { ...ACTION_RULES[a.id], label: a.label, tone: a.tone, needsPin: a.needsPin }, blocked: a.blocked ?? undefined }));
}

/** Why a step cannot run for an order now (not offered, or blocked); undefined when it can. */
export function checkAction(o: FullOrder, id: OrderActionId): string | undefined {
  const found = availableActions(o).find((a) => a.rule.id === id);
  if (!found) return 'هذا الإجراء غير متاح في حالة الطلب الحالية.';
  return found.blocked;
}

/** Money the store still owes the customer, as the server computed it. */
export const refundDue = (o: FullOrder) => o.refundDue ?? 0;

/** Why an order waits for the merchant, as the server computed it (the "needs action" tab). */
export const needsActionReason = (o: FullOrder) => o.needsActionReason || undefined;

/** Notification shown after each step succeeds. */
export const ACTION_DONE: Record<OrderActionId, string> = {
  confirm: 'تم تأكيد الطلب',
  send_confirmation: 'رسالة التأكيد في طريقها للإرسال عبر واتساب',
  process: 'بدأ تجهيز الطلب',
  ship: 'تم تسليم الطلب لشركة الشحن',
  deliver: 'تم تسجيل توصيل الطلب',
  cancel: 'تم إلغاء الطلب',
  refuse: 'تم تسجيل رفض الاستلام',
  return: 'تم تسجيل المرتجع',
  exchange: 'تم تسجيل الاستبدال',
  lost: 'تم تسجيل الشحنة المفقودة أو التالفة',
  reopen: 'أُعيد فتح الطلب',
  confirm_transfer: 'تم تأكيد التحويل',
  remind_transfer: 'تذكير التحويل في طريقه للعميل',
  switch_cod: 'أصبح الدفع عند الاستلام',
  request_prepay: 'سُجّل العربون',
  refund: 'تم رد المبلغ للعميل',
  compensation: 'تم تسجيل تعويض شركة الشحن',
  release: 'بدأ تأكيد الطلب',
  mark_fake: 'أُلغي الطلب الوهمي',
  drop_duplicate: 'أُلغي الطلب المكرر',
};
