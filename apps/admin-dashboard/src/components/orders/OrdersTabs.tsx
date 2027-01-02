import { PhoneMissed, ShieldAlert, ShoppingBag } from 'lucide-react';
import { PageTabs } from '@/components/common/PageTabs';
import { usePendingCounts } from '@/hooks/use-pending-counts';

const TABS = [
  { id: 'orders', to: '/orders', label: 'الطلبات', icon: ShoppingBag },
  { id: 'suspect', to: '/suspect-orders', label: 'الطلبات المشكوك فيها', icon: ShieldAlert },
  { id: 'attempts', to: '/suspect-orders/attempts', label: 'محاولات لم تكتمل', icon: PhoneMissed, about: 'عملاء حاولوا الطلب ولم يُقبل طلبهم.' },
] as const;

/** «إدارة الطلبات» (owner, 2027-01-02): the orders, the ones held for review and the refused attempts as tabs of one page. */
export function OrdersTabs({ active }: { active: (typeof TABS)[number]['id'] }) {
  const waiting = usePendingCounts()['suspect-orders'].count;
  return <PageTabs tabs={TABS.map((t) => (t.id === 'suspect' ? { ...t, count: waiting } : t))} active={active} label="أقسام الطلبات" />;
}
