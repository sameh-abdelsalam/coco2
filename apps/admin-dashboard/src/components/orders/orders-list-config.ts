import { TABLE_PAGE_SIZE } from '@/components/data-table';
import type { DateRange } from 'react-day-picker';
import { format, subDays, startOfMonth, endOfMonth } from 'date-fns';
import { activePaymentApps } from '@/lib/order-flow/payment-options';
import type { FullOrder, LiveOrder } from '@/types';
import type { CsvColumn } from '@/components/data-table';
import { PAYMENT_STATUSES, getPaymentStatus, isPaymentReceived } from '@/lib/payment-status';
import { orderSourceText } from '@/lib/order-sources';
import { STATUS_VIEW_LABELS, orderStatusView, getStatusTextColor } from '@/components/orders/order-statuses';

export const ORDERS_PAGE_SIZE = TABLE_PAGE_SIZE;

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
  statusLabel: STATUS_VIEW_LABELS[order.statusView ?? orderStatusView(order)],
  statusColor: getStatusTextColor(order),
  paymentLabel: getPaymentStatus(order.paymentStatus).label,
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

/** Payment methods of the filter: only the ones the merchant installed and turned on. */
export const paymentMethodFilterOptions = (): Option[] => [{ id: 'all', label: 'الكل' }, ...activePaymentApps().map((a) => ({ id: a.id, label: a.name }))];

export const CUSTOMER_STATUS_FILTER_OPTIONS: Option[] = [
  { id: 'all', label: 'كل الحالات' },
  { id: 'high_delivery', label: 'نسبة استلام عالية (90%+)' },
  { id: 'new', label: 'عميل جديد (بلا طلبات سابقة)' },
  { id: 'risky', label: 'مخاطرة مرتفعة (أقل من 75%)' },
  { id: 'duplicate', label: 'طلبات مكررة من نفس الرقم' },
  { id: 'blocked', label: 'عملاء محظورون' },
];

/** Shorter customer-status labels shown on the filter button itself. */
export const CUSTOMER_STATUS_BUTTON_LABELS: Record<string, string> = {
  high_delivery: 'استلام عالي (90%+)',
  new: 'عميل جديد',
  risky: 'مخاطرة مرتفعة',
  duplicate: 'طلبات مكررة',
  blocked: 'عملاء محظورون',
};

export interface OrderFilterValues {
  statusId: string;
  paymentStatus: string;
  paymentMethod: string;
  customerStatus: string;
  search: string;
  /** A preset period id (today, last_7_days...); the server counts it on the Cairo clock. */
  period?: string;
  /** Period range (inclusive days) of a custom period; undefined means every period. */
  range?: DateRange;
}

/**
 * The list filters as the query of GET /admin/orders. The server filters, searches, counts and pages
 * (internal/orders/list.go), so a filter covers every order of the store, not only the loaded ones.
 */
export const orderListQuery = (f: OrderFilterValues, page: number, limit = ORDERS_PAGE_SIZE): string => {
  const q = new URLSearchParams({ page: String(page), limit: String(limit) });
  const set = (key: string, value: string, all = 'all') => value && value !== all && q.set(key, value);
  set('tab', f.statusId);
  set('paymentStatus', f.paymentStatus);
  set('paymentMethod', f.paymentMethod);
  set('customerStatus', f.customerStatus);
  set('search', f.search.trim(), '');
  if (f.period && f.period !== 'all' && f.period !== 'custom') {
    // A preset goes by name so its days are Cairo days, not the device's (a device in another time
    // zone, or a page left open past midnight, sent the wrong "today").
    q.set('period', f.period);
  } else if (f.range?.from) {
    q.set('period', 'custom');
    q.set('from', format(f.range.from, 'yyyy-MM-dd'));
    q.set('to', format(f.range.to ?? f.range.from, 'yyyy-MM-dd'));
  }
  return q.toString();
};

/** The query of the list as it first opens (no tab, filter or search, page 1); read ahead at sign-in. */
export const FIRST_ORDERS_PAGE_QUERY = orderListQuery({ statusId: 'all', paymentStatus: 'all', paymentMethod: 'all', customerStatus: 'all', search: '' }, 1);

/** How the customer pays, shown small under the payment status. Old orders without a channel fall back to the method. */
export const paymentMethodLabel = (o: FullOrder) => {
  // An exchange's replacement order is paid by the returned pieces' credit, not in cash (third live
  // review, G-10: the list said «كاش» while the details said exchange credit).
  const credit = (o.ledger ?? []).filter((e) => e.kind === 'credit').reduce((s, e) => s + e.amount, 0);
  if (credit > 0) return credit >= o.total ? 'مغطى برصيد الاستبدال' : 'رصيد الاستبدال، والباقي عند الاستلام';
  return o.paymentChannel ?? (o.paymentMethod === 'cod' ? 'الدفع عند الاستلام' : 'دفع إلكتروني');
};
