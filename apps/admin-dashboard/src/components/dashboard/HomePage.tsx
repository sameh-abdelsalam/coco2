import { can } from '@/lib/api/session';
import { useNavigate } from 'react-router-dom';
import { BarChart3, Package, Share2, Truck, Wallet } from 'lucide-react';
import { cn } from 'cn';
import { OverviewMetrics } from '@/components/dashboard/OverviewMetrics';
import { LiveOrdersFeed } from '@/components/dashboard/LiveOrdersFeed';
import { AdTrackingCard } from '@/components/marketing/AdTrackingCard';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { useCollection } from '@/lib/collection';
import { useOrdersPage } from '@/components/orders/use-orders-page';
import { settingsStore } from '@/lib/settings-store';
import { useOverview } from '@/lib/api/reports-api';
import { toLiveOrder } from '@/components/orders/orders-list-config';
import { homeMetrics } from './home-metrics';
import { HomeHero } from './HomeHero';
import { ReportsPanel } from './ReportsPanel';
import { MoneyPanel } from './MoneyPanel';
import { CarriersReport } from './CarriersReport';
import { useReportPeriod } from './report-period';

export type HomeSubTab = 'overview' | 'reports' | 'money' | 'tracking' | 'shipping';

const TABS: { id: HomeSubTab; label: string; icon: typeof Package }[] = [
  { id: 'overview', label: 'النظرة العامة والطلبات', icon: Package },
  { id: 'reports', label: 'التقارير', icon: BarChart3 },
  { id: 'money', label: 'المبالغ', icon: Wallet },
  { id: 'tracking', label: 'تتبع الإعلانات', icon: Share2 },
  { id: 'shipping', label: 'الشحن', icon: Truck },
];

const card = 'motion-enter bg-white rounded-surface border border-[#D4D4D4] shadow-xs p-4 sm:p-5 space-y-3';

/** Overview: the cards and figures of a period, counted on the server, and the newest orders. */
function OverviewTab() {
  const navigate = useNavigate();
  const period = useReportPeriod('last_30_days');
  const overview = useOverview(period.from, period.to);
  // A failed period shows its reason, never the figures of the period asked before it.
  const { error } = overview;
  const data = error ? null : overview.data;
  // The six newest orders as the server has them now (newest first, live names and statuses), not
  // whatever the cache holds (third live review, F-5 and H-8).
  const { rows } = useOrdersPage('limit=6', '');
  const orders = rows.map(toLiveOrder);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">{period.picker}</div>
      {!data ? (
        <div className={cn(card, 'flex items-center justify-center py-10 text-xs text-[#000000]')}>{error || <DotsSpinner />}</div>
      ) : (
        <>
          <HomeHero o={data} />
          <OverviewMetrics metrics={homeMetrics(data, period.label)} />
        </>
      )}
      <LiveOrdersFeed orders={orders} onConfirmWhatsApp={(order) => navigate(`/orders/${order.id}`)} />
      {can('ads.manage') && <AdTrackingCard rows={3} />}
    </div>
  );
}

/** Shipping: every carrier of the period with its cash, and a link to the shipping methods. */
function ShippingTab() {
  const navigate = useNavigate();
  const period = useReportPeriod('last_30_days');
  const overview = useOverview(period.from, period.to);
  // A failed load shows its reason instead of a spinner that never ends or another period's carriers.
  const { error } = overview;
  const data = error ? null : overview.data;
  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm text-[#000000]">جهات الشحن</h3>
          <p className="text-xs text-[#000000]">شحنات الفترة ونتيجتها، والمبالغ التي مع كل جهة للمتجر الآن.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {period.picker}
          <button
            type="button"
            onClick={() => navigate('/shipping')}
            className="motion-micro motion-press bg-[#1DB954] hover:bg-[#1ED760] text-[#000000] text-xs px-4 py-2 rounded-control flex items-center gap-2 cursor-pointer"
          >
            <Truck className="w-4 h-4" />
            إدارة جهات الشحن
          </button>
        </div>
      </div>
      {data ? <CarriersReport carriers={data.carriers} /> : <div className="flex justify-center py-6 text-xs text-[#000000]">{error || <DotsSpinner />}</div>}
    </section>
  );
}

/**
 * Home page with four sub-tabs (overview, reports, ad tracking, shipping). Every figure is counted
 * on the server (GET /admin/reports/overview) and every button opens the real screen. The chosen
 * sub-tab is owned by the app shell so it is kept when the merchant leaves and comes back.
 */
export function HomePage({ homeSubTab, setHomeSubTab }: { homeSubTab: HomeSubTab; setHomeSubTab: (tab: HomeSubTab) => void }) {
  const [settings] = useCollection(settingsStore);
  const storeName = settings[0]?.store.name;
  return (
    <>
      <div className="flex items-center justify-between gap-3 bg-white p-2 rounded-surface border border-[#D4D4D4] shadow-xs overflow-x-auto">
        <div className="flex items-center gap-2">
          {TABS.filter((t) => t.id !== 'tracking' || can('ads.manage')).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setHomeSubTab(t.id)}
              className={cn(
                'motion-micro px-4 py-2 rounded-control text-xs flex items-center gap-2 cursor-pointer whitespace-nowrap',
                homeSubTab === t.id ? 'bg-[#1DB954] text-[#000000] shadow-xs' : 'text-[#000000] hover:bg-[#F2F2F2] hover:text-[#000000]',
              )}
            >
              <t.icon className="w-4 h-4" />
              {t.label}
            </button>
          ))}
        </div>
        {storeName && (
          <div className="hidden sm:flex items-center gap-2 px-3 py-1 rounded-control bg-[#F2F2F2] border border-[#D4D4D4] text-[11px] text-[#000000]">
            <span>المتجر:</span>
            <span className="text-[#000000]">{storeName}</span>
          </div>
        )}
      </div>

      {homeSubTab === 'overview' && <OverviewTab />}
      {homeSubTab === 'reports' && <ReportsPanel />}
      {homeSubTab === 'money' && <MoneyPanel />}
      {homeSubTab === 'tracking' && can('ads.manage') && <AdTrackingCard rows={20} />}
      {homeSubTab === 'shipping' && <ShippingTab />}
    </>
  );
}
