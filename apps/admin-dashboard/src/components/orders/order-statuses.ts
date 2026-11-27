
import { textColorOf, type StatusOption } from '@/components/data-table';
import type { DeliveryStatusId, FullOrder, OrderStatusViewId } from '@/types';

/** One order status tab. */
export interface OrderStatusDef {
  id: string;
  label: string;
}

/** Labels of the stored statuses (used in the activity log and in the engine's messages). */
export const DELIVERY_STATUS_LABELS: Record<DeliveryStatusId, string> = {
  new: 'جديد',
  confirmed: 'تم التأكيد',
  processing: 'قيد التجهيز',
  shipped: 'تم الشحن',
  delivered: 'تم التوصيل',
  cancelled_before_ship: 'ملغي قبل الشحن',
  delivery_refused: 'تم الرفض',
  partial_return: 'مرتجع جزئي',
  full_return: 'مرتجع كامل',
  exchanged: 'تم الاستبدال',
  lost: 'شحنة مفقودة أو تالفة',
};

export const deliveryLabel = (id: DeliveryStatusId) => DELIVERY_STATUS_LABELS[id] ?? id;

/** Labels of the statuses shown in tables, tabs and filters, in display order. */
export const STATUS_VIEW_LABELS: Record<OrderStatusViewId, string> = {
  new: 'جديد',
  awaiting_confirmation: 'قيد التأكيد التلقائي',
  confirmation_failed: 'فشل التأكيد التلقائي',
  payment_failed: 'فشل الدفع الإلكتروني من المتجر',
  confirmed_manual: 'تم التأكيد يدويًا',
  confirmed_auto: 'تم التأكيد تلقائيًا',
  cancelled_manual: 'إلغاء يدوي قبل الشحن',
  cancelled_auto: 'إلغاء تلقائي قبل الشحن',
  processing: 'قيد التجهيز',
  shipped: 'تم الشحن',
  delivered: 'تم التوصيل',
  delivery_refused: 'تم الرفض',
  full_return: 'مرتجع كامل',
  partial_return: 'مرتجع جزئي',
  exchanged: 'تم الاستبدال',
  lost: 'شحنة مفقودة أو تالفة',
};

/**
 * The status shown for an order. Confirmed and cancelled are one stored status each, split here
 * by who did it; a new order whose WhatsApp confirmation got no reply, or whose wallet transfer
 * did not arrive in time, shows its own failure status, and one whose message went out and waits
 * for the customer's answer shows "قيد التأكيد التلقائي" (its own tab: who has not answered yet).
 */
export function orderStatusView(o: FullOrder): OrderStatusViewId {
  switch (o.deliveryStatus) {
    case 'new':
      if (o.transfer?.state === 'failed') return 'payment_failed';
      if (o.confirmation?.state === 'no_reply') return 'confirmation_failed';
      if (o.confirmation?.state === 'waiting_reply') return 'awaiting_confirmation';
      return 'new';
    case 'confirmed':
      return o.confirmedBy === 'auto' ? 'confirmed_auto' : 'confirmed_manual';
    case 'cancelled_before_ship':
      return o.cancelledBy === 'auto' ? 'cancelled_auto' : 'cancelled_manual';
    default:
      return o.deliveryStatus;
  }
}

const VIEW_IDS = Object.keys(STATUS_VIEW_LABELS) as OrderStatusViewId[];

/**
 * The order status tabs, in display order. 'all', 'needs_action' and 'waiting_payment' are
 * computed tabs (see `orderMatchesTab`); the rest are the shown statuses. Tab counters are
 * computed from the orders, never stored here.
 */
export const ORDER_STATUS_DEFINITIONS: OrderStatusDef[] = [
  { id: 'all', label: 'الكل' },
  { id: 'needs_action', label: 'يحتاج إلى إجراء' },
  { id: 'waiting_payment', label: 'في انتظار التحويل من المتجر' },
  ...VIEW_IDS.map((id) => ({ id, label: STATUS_VIEW_LABELS[id] })),
];

/** Solid color of each shown status (selected button; text color in the table). */
export const STATUS_VIEW_SOLID: Record<OrderStatusViewId, string> = {
  new: 'bg-sky-600',
  awaiting_confirmation: 'bg-cyan-600',
  confirmation_failed: 'bg-amber-600',
  payment_failed: 'bg-orange-600',
  confirmed_manual: 'bg-emerald-600',
  confirmed_auto: 'bg-teal-600',
  cancelled_manual: 'bg-slate-500',
  cancelled_auto: 'bg-slate-600',
  processing: 'bg-indigo-600',
  shipped: 'bg-blue-600',
  delivered: 'bg-[#16A34A]',
  delivery_refused: 'bg-rose-600',
  full_return: 'bg-red-700',
  partial_return: 'bg-pink-600',
  exchanged: 'bg-violet-600',
  lost: 'bg-stone-600',
};

/** Every shown status label, used to reserve the width of the status cell. */
export const ORDER_STATUS_LABELS = Object.values(STATUS_VIEW_LABELS);

/** Options for showing the statuses as buttons (read-only lists, filters). */
export const DELIVERY_STATUS_OPTIONS: StatusOption[] = VIEW_IDS.map((id) => ({ id, label: STATUS_VIEW_LABELS[id], solid: STATUS_VIEW_SOLID[id] }));

/** Text color class of an order's shown status. */
export const getStatusTextColor = (o: FullOrder) => textColorOf(STATUS_VIEW_SOLID[o.statusView ?? orderStatusView(o)]);
