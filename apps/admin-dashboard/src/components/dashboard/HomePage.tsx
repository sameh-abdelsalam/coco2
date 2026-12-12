import { can } from '@/lib/api/session';
import { Card } from '@/components/ui/card';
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
import { useOverview, useProfit } from '@/lib/api/reports-api';
import { ProfitCard } from './ProfitCard';
import { ProductProfitCard } from './ProductProfitCard';
import { CampaignProfitCard, CarrierProfitCard, DailyProfitCard } from './ProfitBreakdownCards';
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

/** The box that fills the place of a card while its figures load or fail. */
const loadingBox = 'motion-enter bg-white rounded-surface border border-[#C8C8C8] shadow-xs p-4 sm:p-5';

/** Overview: the cards and figures of a period, counted on the server, and the newest orders. */
function OverviewTab() {
  const navigate = useNavigate();
  const period = useReportPeriod('last_30_days');
  const overview = useOverview(period.from, period.to);
  const profit = useProfit(period.from, period.to);
  const profitData = profit.error ? null : profit.data;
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
        <div className={cn(loadingBox, 'flex items-center justify-center py-10 text-xs text-[#555555]')}>{error || <DotsSpinner />}</div>
      ) : (
        <>
          <HomeHero o={data} />
          {profit.error && <div className={cn(loadingBox, 'text-xs text-rose-700')}>تعذّر تحميل أرقام الربح: {profit.error}</div>}
          {profitData && <ProfitCard p={profitData} periodLabel={period.label} />}
          <OverviewMetrics metrics={homeMetrics(data, period.label)} />
          {profitData && (
            <>
              <DailyProfitCard days={profitData.days} />
              <ProductProfitCard products={profitData.products} />
              <CampaignProfitCard campaigns={profitData.campaigns} />
              <CarrierProfitCard carriers={profitData.carriers} />
            </>
          )}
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
    <Card
      icon={Truck}
      title="جهات الشحن"
      description="شحنات الفترة ونتيجتها، والمبالغ التي مع كل جهة للمتجر الآن."
      bodyClassName="p-4 sm:p-5 space-y-3"
      aside={
        <div className="flex flex-wrap items-center gap-2">
          {period.picker}
          <button
            type="button"
            onClick={() => navigate('/shipping')}
            className="motion-micro motion-press bg-[#0F9D58] hover:bg-[#0B5E3B] text-white text-xs px-4 py-2 rounded-control flex items-center gap-2 cursor-pointer"
          >
            <Truck className="w-4 h-4" />
            إدارة جهات الشحن
          </button>
        </div>
      }
    >
      {data ? <CarriersReport carriers={data.carriers} /> : <div className="flex justify-center py-6 text-xs text-[#555555]">{error || <DotsSpinner />}</div>}
    </Card>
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
      <div className="flex items-center justify-between gap-3 bg-white p-2 rounded-surface border border-[#C8C8C8] shadow-xs overflow-x-auto">
        <div className="flex items-center gap-2">
          {TABS.filter((t) => t.id !== 'tracking' || can('ads.manage')).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setHomeSubTab(t.id)}
              className={cn(
                'motion-micro px-4 py-2 rounded-control text-xs flex items-center gap-2 cursor-pointer whitespace-nowrap',
                homeSubTab === t.id ? 'bg-[#0F9D58] text-white shadow-xs' : 'text-[#555555] hover:bg-[#EAF7F0] hover:text-[#0B5E3B]',
              )}
            >
              <t.icon className="w-4 h-4" />
              {t.label}
            </button>
          ))}
        </div>
        {storeName && (
          <div className="hidden sm:flex items-center gap-2 px-3 py-1 rounded-control bg-[#EAF7F0] border border-[#C8C8C8] text-[11px] text-[#555555]">
            <span>المتجر:</span>
            <span className="text-[#333333]">{storeName}</span>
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
