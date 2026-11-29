import React, { useEffect, useState } from 'react';
import { BarChart3, Settings2 } from 'lucide-react';
import { cn } from 'cn';
import { useOrdersMatching } from '@/components/orders/use-orders-matching';
import { fetchAllCustomers, type Customer } from '@/lib/customers-store';
import type { Tracking } from './tracking/tracking-config';
import type { AdPlatform } from '@/lib/settings-store';
import type { FieldErrors } from '@/components/common/form';
import { storeAddress, useStoreDomain } from '@/lib/api/domain-api';
import { PlatformsCard } from './tracking/PlatformsCard';
import { PurchaseMomentCard } from './tracking/PurchaseMomentCard';
import { TrackingHealthCard } from './tracking/TrackingHealthCard';
import { AdReturnsCard } from './tracking/AdReturnsCard';
import { AudiencesCard } from './tracking/AudiencesCard';
import { OrderSourcesCard } from './tracking/OrderSourcesCard';
import { CampaignLinkCard } from './tracking/CampaignLinkCard';
import { IphoneReadinessCard } from './tracking/IphoneReadinessCard';
import { ProductFeedCard } from './tracking/ProductFeedCard';
import { RecentEventsCard } from './tracking/RecentEventsCard';
import { TrackingOverviewCard } from './tracking/TrackingOverviewCard';
import { ConversionSignalsCard } from './tracking/ConversionSignalsCard';
import { CampaignPerformanceCard } from './tracking/CampaignPerformanceCard';
import { WeeklyReportCard } from './tracking/WeeklyReportCard';

/** The ads center separates performance reporting from the controls that configure tracking. */
export const TrackingSettings: React.FC<{ t: Tracking; set: (p: Partial<Tracking>) => void; storeLink: string; errors?: FieldErrors }> = ({ t, set, storeLink, errors }) => {
  // Every order, read only while this page is open, until the reports are counted on the server
  // (dashboard cleanup plan, step 10).
  const orders = useOrdersMatching('');
  // Campaign links and the Meta domain check use the store's own domain once it works.
  const { domain } = useStoreDomain();
  const address = storeAddress(storeLink, domain);
  // Every customer, read only while this page is open (audience exports need them all).
  const [customers, setCustomers] = useState<Customer[]>([]);
  useEffect(() => {
    let alive = true;
    fetchAllCustomers()
      .then((list) => alive && setCustomers(list))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  const [section, setSection] = useState<'reports' | 'settings'>('reports');
  const [platformToEdit, setPlatformToEdit] = useState<AdPlatform | null>(null);
  const openRecentEvents = () => {
    setSection('reports');
    requestAnimationFrame(() => document.getElementById('recent-tracking-events')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  return (
    <div className="space-y-3">
      <div className="bg-white rounded-surface border border-[#C8C8C8] shadow-xs p-2 flex items-center gap-1" role="tablist" aria-label="أقسام مركز الإعلانات">
        {[
          { id: 'reports' as const, label: 'التقارير', icon: BarChart3 },
          { id: 'settings' as const, label: 'الإعدادات', icon: Settings2 },
        ].map((tab) => {
          const Icon = tab.icon;
          const selected = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setSection(tab.id)}
              className={cn(
                'motion-micro motion-press flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-control text-sm font-bold cursor-pointer',
                selected ? 'bg-[#EAF7F0] text-[#0B5E3B] shadow-xs' : 'text-[#555555] hover:bg-[#EAF7F0] hover:text-[#333333]',
              )}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {section === 'reports' ? (
        <div className="space-y-3" role="tabpanel">
          <TrackingOverviewCard t={t} set={set} />
          <CampaignPerformanceCard t={t} set={set} />
          <AdReturnsCard t={t} set={set} orders={orders} />
          <AudiencesCard customers={customers} />
          <OrderSourcesCard orders={orders} />
          <CampaignLinkCard storeLink={address} />
          <WeeklyReportCard orders={orders} />
          <div id="recent-tracking-events">
            <RecentEventsCard
              onFixPlatform={(platform) => {
                setPlatformToEdit(platform);
                setSection('settings');
              }}
            />
          </div>
        </div>
      ) : (
        <div className="space-y-3" role="tabpanel">
          <PlatformsCard errors={errors} t={t} set={set} openPlatform={platformToEdit} onPlatformOpened={() => setPlatformToEdit(null)} />
          <PurchaseMomentCard t={t} set={set} />
          <ConversionSignalsCard t={t} set={set} />
          <TrackingHealthCard t={t} onOpenRecentEvents={openRecentEvents} />
          <IphoneReadinessCard t={t} set={set} storeLink={address} />
          <ProductFeedCard storeLink={storeLink} />
        </div>
      )}
    </div>
  );
};
