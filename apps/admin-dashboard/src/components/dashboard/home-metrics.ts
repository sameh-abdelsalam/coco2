import { formatMoney } from '@/lib/money';
import type { Overview } from '@/lib/api/reports-api';
import type { MetricCard } from '@/types';

/** The four home page figures, from the server's count of the period (never typed numbers). */
export function homeMetrics(o: Overview, period: string): MetricCard[] {
  const finished = o.delivered + o.refused;
  return [
    {
      title: 'المبيعات المستلمة',
      value: formatMoney(o.sales),
      change: `${formatMoney(o.heldByCarriers)} لدى جهات الشحن والمندوبين ولم يُورَّد بعد، قبل خصم الرسوم`,
      isPositive: true,
      timeframe: period,
    },
    { title: 'عدد الطلبات', value: `${o.orders} طلب`, change: `${o.delivered} استلمها العملاء`, isPositive: true, timeframe: period },
    { title: 'تحتاج تدخّلك', value: `${o.needsAction} طلب`, change: 'افتح تبويب تحتاج تدخّلك في الطلبات', isPositive: o.needsAction === 0, timeframe: 'الآن' },
    {
      title: 'نسبة الاستلام',
      value: o.deliveryRate === null ? 'لا توجد طلبات منتهية' : `${o.deliveryRate}%`,
      change: finished ? `${o.refused} رفض من ${finished} طلبًا منتهيًا` : 'تظهر بعد أول طلب منتهٍ',
      isPositive: (o.deliveryRate ?? 100) >= 80,
      timeframe: period,
    },
  ];
}
