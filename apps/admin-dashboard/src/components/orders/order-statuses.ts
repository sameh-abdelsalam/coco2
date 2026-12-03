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
  awaiting_confirmation: 'قيد التأكيد',
  confirmation_failed: 'فشل التأكيد',
  payment_failed: 'فشل التحويل',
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
 * The status shown for an order. Confirmed and cancelled are one stored status each, split here
 * by who did it; a new order whose WhatsApp confirmation got no reply, or whose wallet transfer
 * did not arrive in time, shows its own failure status, and one whose message went out and waits
 * for the customer's answer shows "قيد التأكيد" (its own tab: who has not answered yet).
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
 * computed tabs (the `tab` filter of GET /admin/orders); the rest are the shown statuses. Tab
 * counters are counted by the server (`tabCounts`), never stored here.
 */
export const ORDER_STATUS_DEFINITIONS: OrderStatusDef[] = [
  { id: 'all', label: 'الكل' },
  { id: 'needs_action', label: 'تحتاج تدخّلك' },
  { id: 'waiting_payment', label: 'انتظار التحويل' },
  ...VIEW_IDS.map((id) => ({ id, label: STATUS_VIEW_LABELS[id] })),
];

/** Solid color of each shown status (selected button; text color in the table). */
export const STATUS_VIEW_SOLID: Record<OrderStatusViewId, string> = {
  new: 'bg-[#33A4FA]',
  awaiting_confirmation: 'bg-[#33A4FA]',
  confirmation_failed: 'bg-[#3A4EFB]',
  payment_failed: 'bg-[#33A4FA]',
  confirmed_manual: 'bg-[#3A4EFB]',
  confirmed_auto: 'bg-[#33A4FA]',
  cancelled_manual: 'bg-[#33A4FA]',
  cancelled_auto: 'bg-[#33A4FA]',
  processing: 'bg-[#33A4FA]',
  shipped: 'bg-[#33A4FA]',
  delivered: 'bg-[#3A4EFB]',
  delivery_refused: 'bg-[#252943]',
  full_return: 'bg-[#33A4FA]',
  partial_return: 'bg-[#33A4FA]',
  exchanged: 'bg-[#33A4FA]',
  lost: 'bg-[#33A4FA]',
};

/** Every shown status label, used to reserve the width of the status cell. */
export const ORDER_STATUS_LABELS = Object.values(STATUS_VIEW_LABELS);

/** Text color class of an order's shown status. */
export const getStatusTextColor = (o: FullOrder) => textColorOf(STATUS_VIEW_SOLID[o.statusView ?? orderStatusView(o)]);
