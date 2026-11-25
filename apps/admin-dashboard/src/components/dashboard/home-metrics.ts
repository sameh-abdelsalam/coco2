import { formatMoney } from '@/lib/money';
import { moneySummary } from '@/lib/order-flow/ledger';
import { needsActionReason } from '@/lib/order-flow/rules';
import type { FullOrder, MetricCard } from '@/types';

/** Home page figures computed from the orders (no typed numbers). */
export function homeMetrics(orders: FullOrder[]): MetricCard[] {
  const delivered = orders.filter((o) => ['delivered', 'partial_return', 'exchanged'].includes(o.deliveryStatus));
  const closed = orders.filter((o) => ['delivered', 'partial_return', 'full_return', 'exchanged', 'delivery_refused'].includes(o.deliveryStatus));
  const received = orders.reduce((s, o) => s + moneySummary(o).net, 0);
  const held = orders.reduce((s, o) => s + moneySummary(o).heldByCarrier, 0);
  const rate = closed.length ? Math.round((delivered.length / closed.length) * 100) : 100;
  return [
    { title: 'مبالغ وصلت من العملاء', value: formatMoney(received), change: `${formatMoney(held)} مع الشحن`, isPositive: true, timeframe: 'كل الطلبات' },
    { title: 'عدد الطلبات', value: `${orders.length} طلب`, change: `${delivered.length} تم توصيلها`, isPositive: true, timeframe: 'كل الطلبات' },
    { title: 'تحتاج إجراء منك', value: `${orders.filter((o) => needsActionReason(o)).length} طلب`, change: 'افتح تبويب يحتاج إلى إجراء', isPositive: false, timeframe: 'الآن' },
    { title: 'نسبة الاستلام', value: `${rate}%`, change: `${closed.length - delivered.length} رفض أو مرتجع كامل`, isPositive: rate >= 80, timeframe: 'الطلبات المغلقة' },
  ];
}
