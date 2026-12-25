import { textColorOf } from '@/components/data-table';
import type { FullOrder, OrderStatusViewId } from '@/types';

/** One order status tab. */
export interface OrderStatusDef {
  id: string;
  label: string;
}

/** Labels of the statuses shown in tables, tabs and filters, in display order. */
export const STATUS_VIEW_LABELS: Record<OrderStatusViewId, string> = {
  new: 'جديد',
  under_review: 'قيد المراجعة',
  awaiting_confirmation: 'قيد التأكيد',
  action_needed: 'يحتاج إجراء',
  confirmed_manual: 'تم التأكيد يدويًا',
  confirmed_auto: 'تم التأكيد تلقائيًا',
  cancelled_manual: 'ملغي يدويًا',
  cancelled_auto: 'ملغي تلقائيًا',
  processing: 'قيد التجهيز',
  shipped: 'تم الشحن',
  delivered: 'تم التوصيل',
  delivery_refused: 'تم الرفض',
  full_return: 'مرتجع كامل',
  partial_return: 'مرتجع جزئي',
  exchanged: 'تم الاستبدال',
  lost: 'مفقودة أو تالفة',
};

/**
 * The status shown for an order when the server sent none. Confirmed and cancelled are one stored
 * status each, split here by who did it; a new order whose message went out and waits for the
 * customer's answer shows "قيد التأكيد". «يحتاج إجراء» comes only from the server (its problem).
 */
export function orderStatusView(o: FullOrder): OrderStatusViewId {
  if (o.statusView) return o.statusView;
  switch (o.deliveryStatus) {
    case 'new':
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
 * The order status tabs, in display order. 'all' and 'waiting_payment' are computed tabs (the
 * `tab` filter of GET /admin/orders); the rest are the shown statuses, «يحتاج إجراء» among them.
 * Tab counters are counted by the server (`tabCounts`), never stored here.
 */
export const ORDER_STATUS_DEFINITIONS: OrderStatusDef[] = [
  { id: 'all', label: 'الكل' },
  { id: 'waiting_payment', label: 'انتظار التحويل' },
  // Held orders have their own page (/suspect-orders).
  ...VIEW_IDS.filter((id) => id !== 'under_review').map((id) => ({ id, label: STATUS_VIEW_LABELS[id] })),
];

/** Solid color of each shown status (selected button; text color in the table). */
export const STATUS_VIEW_SOLID: Record<OrderStatusViewId, string> = {
  new: 'bg-sky-600',
  under_review: 'bg-amber-600',
  awaiting_confirmation: 'bg-cyan-600',
  action_needed: 'bg-rose-600',
  confirmed_manual: 'bg-emerald-600',
  confirmed_auto: 'bg-teal-600',
  cancelled_manual: 'bg-slate-500',
  cancelled_auto: 'bg-slate-600',
  processing: 'bg-indigo-600',
  shipped: 'bg-blue-600',
  delivered: 'bg-[var(--c-brand)]',
  delivery_refused: 'bg-rose-600',
  full_return: 'bg-red-700',
  partial_return: 'bg-pink-600',
  exchanged: 'bg-violet-600',
  lost: 'bg-stone-600',
};

/** Every shown status label, used to reserve the width of the status cell. */
export const ORDER_STATUS_LABELS = Object.values(STATUS_VIEW_LABELS);

/** Text color class of an order's shown status. */
export const getStatusTextColor = (o: FullOrder) => textColorOf(STATUS_VIEW_SOLID[o.statusView ?? orderStatusView(o)]);
