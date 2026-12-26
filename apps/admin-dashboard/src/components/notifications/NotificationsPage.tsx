import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, Bell, CalendarClock, CircleDollarSign, MessageCircle, Package, ShoppingBag } from 'lucide-react';
import { NoticesList } from '@/components/common/NoticesList';
import { PageTabs } from '@/components/common/PageTabs';
import { Card } from '@/components/ui/card';
import { useNotices } from '@/lib/notices';

/** The tabs; the kinds in each are the server's (`groups` in internal/notify/notify.go). */
const TABS = [
  { id: '', label: 'الكل', icon: Bell, about: 'كل ما حدث في متجرك، الأحدث أولًا. اضغط على الإشعار لفتح ما يخصه.' },
  { id: 'orders', label: 'الطلبات', icon: ShoppingBag, about: 'الطلبات الجديدة، وتأكيد العملاء وإلغاؤهم، والتسليم والرفض والمرتجعات.' },
  { id: 'money', label: 'المبالغ', icon: CircleDollarSign, about: 'الطلبات التي سُددت، والتحويلات والتوريدات التي تحتاج مراجعة.' },
  { id: 'stock', label: 'المخزون', icon: Package, about: 'المنتجات التي نفدت أو قاربت على النفاد.' },
  { id: 'messages', label: 'الرسائل', icon: MessageCircle, about: 'محادثات العملاء التي تنتظر الرد.' },
  { id: 'errors', label: 'الأخطاء والربط', icon: AlertTriangle, about: 'ما توقف ويحتاج إصلاحًا: القنوات وشركات الشحن والدومين والمواقع المربوطة.' },
  { id: 'billing', label: 'الاشتراك', icon: CalendarClock, about: 'مواعيد الاشتراك والرد على طلبات التصميم.' },
];

/** Every notification of the store in one page (owner, 2026-12-26); the bell opens it. */
export function NotificationsPage() {
  const [params] = useSearchParams();
  const tab = TABS.find((t) => t.id === (params.get('tab') ?? '')) ?? TABS[0];
  return <Tab key={tab.id} tab={tab} />;
}

function Tab({ tab }: { tab: (typeof TABS)[number] }) {
  const n = useNotices(tab.id);
  return (
    <div className="space-y-3 pb-4">
      <PageTabs
        label="أقسام الإشعارات"
        active={tab.id}
        tabs={TABS.map((t) => ({ ...t, to: t.id ? `/notifications?tab=${t.id}` : '/notifications', count: t.id ? n.byGroup[t.id] : n.unread }))}
      />
      <Card icon={tab.icon} title={tab.id ? `إشعارات ${tab.label}` : 'كل الإشعارات'} description={tab.about} bodyClassName="p-0">
        <NoticesList
          list={n.data}
          unread={tab.id ? (n.byGroup[tab.id] ?? 0) : n.unread}
          group={tab.id}
          onChanged={() => void n.reload()}
          failed={n.failed}
          loading={n.loading}
          onRetry={() => void n.reload()}
          onMore={n.more ? n.loadMore : undefined}
          empty="لا توجد إشعارات هنا بعد."
        />
      </Card>
    </div>
  );
}
