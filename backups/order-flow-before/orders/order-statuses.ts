import { textColorOf, type StatusOption } from '@/components/data-table';

/** One order delivery status (also an order-list tab). */
export interface OrderStatusDef {
  id: string;
  label: string;
}

/**
 * The order status tabs, in display order. 'all' and 'needs_action' are tabs only;
 * the rest are the delivery statuses an order can have. Tab counters are computed
 * from the orders, never stored here.
 */
export const ORDER_STATUS_DEFINITIONS: OrderStatusDef[] = [
  { id: 'all', label: 'الكل' },
  { id: 'needs_action', label: 'يحتاج إلى إجراء' },
  { id: 'waiting_payment', label: 'في انتظار الدفع من المتجر' },
  { id: 'new', label: 'جديد' },
  { id: 'confirmed', label: 'تم التأكيد' },
  { id: 'processing', label: 'قيد التجهيز' },
  { id: 'with_courier', label: 'مع المندوب' },
  { id: 'delivered', label: 'تم التوصيل' },
  { id: 'postponed', label: 'مؤجّل' },
  { id: 'cancelled_before_ship', label: 'ملغي قبل الشحن' },
  { id: 'delivery_refused', label: 'رفض الاستلام' },
  { id: 'partial_return', label: 'مرتجع جزئي' },
  { id: 'full_return', label: 'مرتجع كامل' },
  { id: 'exchanged', label: 'تم الاستبدال' },
];

/** Badge styles of the delivery statuses an order can be moved to. */
export const DELIVERY_STATUS_BADGES: Record<string, string> = {
  waiting_payment: 'bg-amber-50 text-amber-900 border border-amber-300',
  new: 'bg-sky-50 text-sky-900 border border-sky-300',
  confirmed: 'bg-emerald-50 text-emerald-900 border border-emerald-300',
  processing: 'bg-indigo-50 text-indigo-900 border border-indigo-300',
  with_courier: 'bg-blue-50 text-blue-900 border border-blue-300',
  delivered: 'bg-[#E5F5EB] text-[#007E33] border border-[#00A844]/30',
  postponed: 'bg-orange-50 text-orange-900 border border-orange-300',
  cancelled_before_ship: 'bg-slate-100 text-slate-700 border border-slate-300',
  delivery_refused: 'bg-rose-50 text-rose-800 border border-rose-300',
  partial_return: 'bg-pink-50 text-pink-900 border border-pink-300',
  full_return: 'bg-red-50 text-red-900 border border-red-300',
  exchanged: 'bg-violet-50 text-violet-900 border border-violet-300',
};

/** Solid background of each delivery status (selected button in the change accordion; text color in the table). */
export const DELIVERY_STATUS_SOLID: Record<string, string> = {
  waiting_payment: 'bg-amber-500',
  new: 'bg-sky-600',
  confirmed: 'bg-emerald-600',
  processing: 'bg-indigo-600',
  with_courier: 'bg-blue-600',
  delivered: 'bg-[#00A844]',
  postponed: 'bg-orange-500',
  cancelled_before_ship: 'bg-slate-500',
  delivery_refused: 'bg-rose-600',
  partial_return: 'bg-pink-600',
  full_return: 'bg-red-700',
  exchanged: 'bg-violet-600',
};

/** Statuses an order can actually be in (tabs without a badge, such as 'all', are excluded). */
export const DELIVERY_STATUSES = ORDER_STATUS_DEFINITIONS.filter((s) => s.id in DELIVERY_STATUS_BADGES);

/** Every tab label, used to reserve the width of the delivery status cell. */
export const ORDER_STATUS_LABELS = ORDER_STATUS_DEFINITIONS.map((d) => d.label);

/**
 * Options for the delivery status changer. Orders store the status by its label,
 * so the option id is the label.
 */
export const DELIVERY_STATUS_OPTIONS: StatusOption[] = DELIVERY_STATUSES.map((d) => ({
  id: d.label,
  label: d.label,
  solid: DELIVERY_STATUS_SOLID[d.id],
}));

/** Text color class of a delivery status label. */
export const getDeliveryTextColor = (label: string) => {
  const def = ORDER_STATUS_DEFINITIONS.find((d) => d.label === label);
  return textColorOf(def ? DELIVERY_STATUS_SOLID[def.id] : undefined);
};
