import { textColorOf, type StatusOption } from '@/components/data-table';
import type { DeliveryStatusId } from '@/types';

/** One order delivery status (also an order-list tab). */
export interface OrderStatusDef {
  id: string;
  label: string;
}

/** Labels of the delivery statuses an order can be in. */
export const DELIVERY_STATUS_LABELS: Record<DeliveryStatusId, string> = {
  new: 'جديد',
  confirmed: 'تم التأكيد',
  processing: 'قيد التجهيز',
  with_courier: 'مع المندوب',
  delivery_failed: 'تعذّر التسليم',
  postponed: 'مؤجّل',
  delivered: 'تم التوصيل',
  cancelled_before_ship: 'ملغي قبل الشحن',
  delivery_refused: 'رفض الاستلام',
  partial_return: 'مرتجع جزئي',
  full_return: 'مرتجع كامل',
  exchanged: 'تم الاستبدال',
  lost: 'شحنة مفقودة أو تالفة',
};

export const deliveryLabel = (id: DeliveryStatusId) => DELIVERY_STATUS_LABELS[id] ?? id;

/** Finds a status id by its label (used once to read old sample data). */
export const deliveryIdOf = (label: string): DeliveryStatusId | undefined =>
  (Object.keys(DELIVERY_STATUS_LABELS) as DeliveryStatusId[]).find((k) => DELIVERY_STATUS_LABELS[k] === label);

/**
 * The order status tabs, in display order. 'all', 'needs_action' and 'waiting_payment' are
 * computed tabs (see `orderMatchesTab`); the rest are the delivery statuses. Tab counters are
 * computed from the orders, never stored here.
 */
export const ORDER_STATUS_DEFINITIONS: OrderStatusDef[] = [
  { id: 'all', label: 'الكل' },
  { id: 'needs_action', label: 'يحتاج إلى إجراء' },
  { id: 'waiting_payment', label: 'في انتظار التحويل' },
  ...(Object.keys(DELIVERY_STATUS_LABELS) as DeliveryStatusId[]).map((id) => ({ id, label: DELIVERY_STATUS_LABELS[id] })),
];

/** Badge styles of the delivery statuses. */
export const DELIVERY_STATUS_BADGES: Record<DeliveryStatusId, string> = {
  new: 'bg-sky-50 text-sky-900 border border-sky-300',
  confirmed: 'bg-emerald-50 text-emerald-900 border border-emerald-300',
  processing: 'bg-indigo-50 text-indigo-900 border border-indigo-300',
  with_courier: 'bg-blue-50 text-blue-900 border border-blue-300',
  delivery_failed: 'bg-amber-50 text-amber-900 border border-amber-300',
  postponed: 'bg-orange-50 text-orange-900 border border-orange-300',
  delivered: 'bg-[#E5F5EB] text-[#007E33] border border-[#00A844]/30',
  cancelled_before_ship: 'bg-slate-100 text-slate-700 border border-slate-300',
  delivery_refused: 'bg-rose-50 text-rose-800 border border-rose-300',
  partial_return: 'bg-pink-50 text-pink-900 border border-pink-300',
  full_return: 'bg-red-50 text-red-900 border border-red-300',
  exchanged: 'bg-violet-50 text-violet-900 border border-violet-300',
  lost: 'bg-stone-100 text-stone-800 border border-stone-300',
};

/** Solid color of each delivery status (selected button; text color in the table). */
export const DELIVERY_STATUS_SOLID: Record<DeliveryStatusId, string> = {
  new: 'bg-sky-600',
  confirmed: 'bg-emerald-600',
  processing: 'bg-indigo-600',
  with_courier: 'bg-blue-600',
  delivery_failed: 'bg-amber-500',
  postponed: 'bg-orange-500',
  delivered: 'bg-[#00A844]',
  cancelled_before_ship: 'bg-slate-500',
  delivery_refused: 'bg-rose-600',
  partial_return: 'bg-pink-600',
  full_return: 'bg-red-700',
  exchanged: 'bg-violet-600',
  lost: 'bg-stone-600',
};

/** Statuses an order can actually be in. */
export const DELIVERY_STATUSES = ORDER_STATUS_DEFINITIONS.filter((s) => s.id in DELIVERY_STATUS_BADGES);

/** Every tab label, used to reserve the width of the delivery status cell. */
export const ORDER_STATUS_LABELS = ORDER_STATUS_DEFINITIONS.map((d) => d.label);

/** Options for showing the statuses as buttons (read-only lists, filters). */
export const DELIVERY_STATUS_OPTIONS: StatusOption[] = DELIVERY_STATUSES.map((d) => ({
  id: d.id,
  label: d.label,
  solid: DELIVERY_STATUS_SOLID[d.id as DeliveryStatusId],
}));

/** Text color class of a delivery status (by id or label). */
export const getDeliveryTextColor = (idOrLabel: string) => {
  const id = (idOrLabel in DELIVERY_STATUS_SOLID ? idOrLabel : deliveryIdOf(idOrLabel)) as DeliveryStatusId | undefined;
  return textColorOf(id ? DELIVERY_STATUS_SOLID[id] : undefined);
};
