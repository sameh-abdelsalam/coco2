import type { LiveOrder, MetricCard } from '@/types';

/** Sample figures for the home page until the backend exists. */
export const INITIAL_METRICS: MetricCard[] = [
  {
    title: 'إجمالي المبيعات (GMV)',
    value: '1,428,950 ج.م',
    change: '+18.4%',
    isPositive: true,
    timeframe: 'أمس',
  },
  {
    title: 'عدد الطلبات اليومية',
    value: '4,289 طلب',
    change: '+12.1%',
    isPositive: true,
    timeframe: 'أمس',
  },
  {
    title: 'المتسوقون النشطون',
    value: '18,420 متسوق',
    change: '+32.8%',
    isPositive: true,
    timeframe: 'الساعة السابقة',
  },
  {
    title: 'معدل التحويل الفعلي',
    value: '4.82%',
    change: '+0.6%',
    isPositive: true,
    timeframe: 'الأسبوع الماضي',
  },
];

/** Sample live orders shown on the home page feed. */
export const INITIAL_ORDERS: LiveOrder[] = [
  {
    id: 'ord_101',
    orderNumber: '#ORD-98241',
    customerName: 'طارق عبد الله',
    customerEmail: 'tariq@example.com',
    total: 850,
    currency: 'ج.م',
    itemsCount: 3,
    status: 'pending',
    paymentStatus: 'pending',
    createdAt: 'منذ دقيقة واحدة',
  },
  {
    id: 'ord_102',
    orderNumber: '#ORD-98242',
    customerName: 'منى القحطاني',
    customerEmail: 'mona@example.com',
    total: 2150,
    currency: 'ج.م',
    itemsCount: 1,
    status: 'processing',
    paymentStatus: 'paid',
    createdAt: 'منذ 3 دقائق',
  },
  {
    id: 'ord_103',
    orderNumber: '#ORD-98243',
    customerName: 'كريم محمود',
    customerEmail: 'karim@example.com',
    total: 420,
    currency: 'ج.م',
    itemsCount: 2,
    status: 'completed',
    paymentStatus: 'paid',
    createdAt: 'منذ 5 دقائق',
  },
];
