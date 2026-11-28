import type { DateRange } from 'react-day-picker';
import { needsActionReason, waitsForTransfer } from '@/lib/order-flow/rules';
import { subDays, startOfMonth, endOfMonth } from 'date-fns';
import type { FullOrder, LiveOrder } from '@/types';
import type { CsvColumn } from '@/components/data-table';
import { PAYMENT_STATUSES, getPaymentStatus, isPaymentReceived } from '@/lib/payment-status';
import { orderSourceText } from '@/lib/order-sources';

export const ORDERS_PAGE_SIZE = 10;

export const getOrderId = (o: FullOrder) => o.id;

export const ORDER_CSV_COLUMNS: CsvColumn<FullOrder>[] = [
  { header: 'رقم الطلب', value: (o) => o.orderNumber },
  { header: 'التاريخ', value: (o) => o.date },
  { header: 'المصدر', value: (o) => orderSourceText(o) },
  { header: 'العميل', value: (o) => o.customerName },
  { header: 'الهاتف', value: (o) => o.customerPhone },
  { header: 'المدينة', value: (o) => o.customerCity },
  { header: 'نسبة الاستلام', value: (o) => `${o.deliverySuccessRate}%` },
  { header: 'المنتجات', value: (o) => o.itemsSummary },
  { header: 'الإجمالي', value: (o) => `${o.total} ${o.currency}` },
  { header: 'حالة الدفع', value: (o) => getPaymentStatus(o.paymentStatus).label },
  { header: 'حالة التوصيل', value: (o) => o.deliveryStatusLabel },
  { header: 'شركة الشحن', value: (o) => o.carrierLabel },
  { header: 'رقم التتبع', value: (o) => o.trackingNumber },
];

/** A waybill can be printed for an order assigned to a company or courier that is not closed. */
export const labelIneligibleReason = (o: FullOrder): string | null => {
  if (!o.carrier || !o.carrierLabel) return 'لم يُسند الطلب لشركة شحن أو مندوب';
  if (o.deliveryStatus === 'cancelled_before_ship') return 'الطلب ملغي';
  if (o.deliveryStatus === 'delivered') return 'تم توصيل الطلب';
  if (['delivery_refused', 'full_return', 'exchanged', 'cancelled_before_ship', 'lost'].includes(o.deliveryStatus)) return 'الطلب مغلق';
  return null;
};

/** Adapts a full order to the shape the WhatsApp confirmation dialog expects. */
export const toLiveOrder = (order: FullOrder): LiveOrder => ({
  id: order.id,
  orderNumber: order.orderNumber,
  customerName: order.customerName,
  customerEmail: order.customerPhone,
  total: order.total,
  currency: order.currency,
  itemsCount: order.itemsCount,
  status: order.deliveryStatus === 'delivered' ? 'completed' : 'pending',
  paymentStatus: isPaymentReceived(order.paymentStatus) ? 'paid' : 'pending',
  createdAt: order.date,
});

type Option = { id: string; label: string };

/** Preset periods; 'custom' is chosen from the floating calendar. */
export const PERIOD_PRESETS: Option[] = [
  { id: 'all', label: 'كل الفترات' },
  { id: 'today', label: 'اليوم' },
  { id: 'yesterday', label: 'أمس' },
  { id: 'last_7_days', label: 'آخر 7 أيام' },
  { id: 'this_month', label: 'هذا الشهر' },
  { id: 'last_30_days', label: 'آخر 30 يوم' },
];

/** Date range covered by a preset period, counted from today. */
export const rangeForPeriod = (period: string): DateRange | undefined => {
  const today = new Date();
  if (period === 'today') return { from: today, to: today };
  if (period === 'yesterday') return { from: subDays(today, 1), to: subDays(today, 1) };
  if (period === 'last_7_days') return { from: subDays(today, 6), to: today };
  if (period === 'this_month') return { from: startOfMonth(today), to: endOfMonth(today) };
  if (period === 'last_30_days') return { from: subDays(today, 29), to: today };
  return undefined;
};

export const PAYMENT_STATUS_FILTER_OPTIONS: Option[] = [
  { id: 'all', label: 'الكل' },
  ...PAYMENT_STATUSES.map((p) => ({ id: p.id, label: p.label })),
];

export const PAYMENT_METHOD_FILTER_OPTIONS: Option[] = [
  { id: 'all', label: 'الكل' },
  { id: 'cod', label: 'الدفع عند الاستلام (COD)' },
  { id: 'online', label: 'الدفع الإلكتروني (مدى / فيزا)' },
  { id: 'apple_pay', label: 'Apple Pay' },
  { id: 'tamara', label: 'تمارا تقسيط' },
  { id: 'bank_transfer', label: 'تحويل بنكي' },
];

/** Shorter payment-method labels shown on the filter button itself. */
export const PAYMENT_METHOD_BUTTON_LABELS: Record<string, string> = {
  cod: 'عند الاستلام (COD)',
  online: 'إلكتروني (مدى/فيزا)',
  apple_pay: 'Apple Pay',
  tamara: 'تمارا',
  bank_transfer: 'تحويل بنكي',
};

export const ASSIGNEE_FILTER_OPTIONS: Option[] = [
  { id: 'all', label: 'كل المسؤولين' },
  { id: 'ops_team', label: 'فريق العمليات والتأكيد' },
  { id: 'tariq', label: 'طارق عبد الله' },
  { id: 'mona', label: 'منى القحطاني' },
  { id: 'unassigned', label: 'غير مسند لأحد' },
];

/** Shorter assignee labels shown on the filter button itself. */
export const ASSIGNEE_BUTTON_LABELS: Record<string, string> = {
  ops_team: 'فريق العمليات',
  tariq: 'طارق عبد الله',
  mona: 'منى القحطاني',
  unassigned: 'غير مسند',
};

export const CUSTOMER_STATUS_FILTER_OPTIONS: Option[] = [
  { id: 'all', label: 'كل الحالات' },
  { id: 'high_delivery', label: 'نسبة استلام عالية (90%+)' },
  { id: 'vip', label: 'عميل VIP متكرر' },
  { id: 'new', label: 'عميل جديد' },
  { id: 'risky', label: 'مخاطرة مرتفعة' },
];

/** Shorter customer-status labels shown on the filter button itself. */
export const CUSTOMER_STATUS_BUTTON_LABELS: Record<string, string> = {
  high_delivery: 'استلام عالي (90%+)',
  vip: 'عميل VIP',
  new: 'عميل جديد',
  risky: 'مخاطرة مرتفعة',
};

export interface OrderFilterValues {
  statusId: string;
  paymentStatus: string;
  paymentMethod: string;
  customerStatus: string;
  search: string;
}

/** Status tabs: computed tabs (needs action, waiting for transfer) and one tab per delivery status. */
export const orderMatchesTab = (order: FullOrder, tabId: string) =>
  tabId === 'all' ? true : tabId === 'needs_action' ? !!needsActionReason(order) : tabId === 'waiting_payment' ? waitsForTransfer(order) : (order.statusView ?? order.deliveryStatus) === tabId;

/**
 * True when the order passes the list filters. The period and assignee filters are
 * shown but not applied yet: sample orders have no real dates or assignees.
 */
export const matchesOrderFilters = (order: FullOrder, f: OrderFilterValues): boolean => {
  if (!orderMatchesTab(order, f.statusId)) return false;

  if (f.paymentStatus !== 'all' && order.paymentStatus !== f.paymentStatus) return false;

  if (f.paymentMethod === 'cod' && order.paymentMethod !== 'cod') return false;
  if (f.paymentMethod === 'online' && order.paymentMethod !== 'online') return false;

  if (f.customerStatus === 'high_delivery' && order.deliverySuccessRate < 90) return false;
  if (f.customerStatus === 'risky' && order.deliverySuccessRate >= 75) return false;

  if (f.search.trim()) {
    const q = f.search.toLowerCase();
    const matches =
      order.orderNumber.toLowerCase().includes(q) ||
      order.customerName.toLowerCase().includes(q) ||
      order.customerPhone.includes(q) ||
      order.customerCity.toLowerCase().includes(q) ||
      order.trackingNumber.toLowerCase().includes(q);
    if (!matches) return false;
  }

  return true;
};

/** How the customer pays, shown small under the payment status. Old orders without a channel fall back to the method. */
export const paymentMethodLabel = (o: FullOrder) => o.paymentChannel ?? (o.paymentMethod === 'cod' ? 'الدفع عند الاستلام' : 'دفع إلكتروني');
