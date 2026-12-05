import React, { useState } from 'react';
import { BarChart3, Settings2 } from 'lucide-react';
import { cn } from 'cn';
import type { Tracking } from './tracking/tracking-config';
import type { AdPlatform } from '@/lib/settings-store';
import type { FieldErrors } from '@/components/common/form';
import type { SectionOf } from '@/lib/section-save';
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
import { ConversionSignalsCard, StoreEventsCard } from './tracking/ConversionSignalsCard';
import { CampaignPerformanceCard, CampaignSpendCard } from './tracking/CampaignPerformanceCard';
import { WeeklyReportCard } from './tracking/WeeklyReportCard';
import { MetaAdsConnectCard } from './tracking/MetaAdsConnectCard';
import { MetaAudiencesCard } from './tracking/MetaAudiencesCard';
import { MetaCatalogCard } from './tracking/MetaCatalogCard';

/** The ads center separates performance reporting from the controls that configure tracking. */
export const TrackingSettings: React.FC<{
  t: Tracking;
  set: (p: Partial<Tracking>) => void;
  storeLink: string;
  errors?: FieldErrors;
  /** Asks the settings page for the save row of one container here. */
  section: SectionOf<Tracking>;
  validatePlatforms: () => boolean;
}> = ({ t, set, storeLink, errors, section, validatePlatforms }) => {
  // Every figure on this page is counted on the server (`/admin/ads/*`); the page never reads every
  // order or customer (owner, 2026-11-30).
  // Campaign links and the Meta domain check use the store's own domain once it works.
  const { domain } = useStoreDomain();
  const address = storeAddress(storeLink, domain);
  // A save error on a pixel id opens the settings section, where that field is.
  const hasError = Object.keys(errors ?? {}).some((k) => k.startsWith('tracking-'));
  const [pane, setPane] = useState<'reports' | 'settings'>(hasError ? 'settings' : 'reports');
  const [seenErrors, setSeenErrors] = useState(errors);
  if (errors !== seenErrors) {
    setSeenErrors(errors);
    if (hasError) setPane('settings');
  }
  const [platformToEdit, setPlatformToEdit] = useState<AdPlatform | null>(null);
  // Changes when the spend card saves, so the performance card reads its figures again.
  const [spentAt, setSpentAt] = useState(0);
  const openRecentEvents = () => {
    setPane('reports');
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
          const selected = pane === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setPane(tab.id)}
              className={cn(
                'motion-micro motion-press flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-control text-sm font-bold cursor-pointer',
                selected ? 'bg-[#0F9D58] text-white shadow-xs' : 'text-[#555555] hover:bg-[#EAF7F0] hover:text-[#333333]',
              )}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {pane === 'reports' ? (
        <div className="space-y-3" role="tabpanel">
          <TrackingOverviewCard t={t} set={set} />
          <CampaignPerformanceCard t={t} set={set} reloadKey={spentAt} />
          <CampaignSpendCard onSaved={() => setSpentAt(Date.now())} />
          <AdReturnsCard t={t} set={set} section={section('spend', ['spend'])} />
          <AudiencesCard />
          <OrderSourcesCard />
          <CampaignLinkCard storeLink={address} />
          <WeeklyReportCard />
          <div id="recent-tracking-events">
            <RecentEventsCard
              onFixPlatform={(platform) => {
                setPlatformToEdit(platform);
                setPane('settings');
              }}
            />
          </div>
        </div>
      ) : (
        <div className="space-y-3" role="tabpanel">
          <MetaAdsConnectCard />
          <MetaAudiencesCard />
          <MetaCatalogCard />
          <PlatformsCard
            errors={errors}
            t={t}
            set={set}
            openPlatform={platformToEdit}
            onPlatformOpened={() => setPlatformToEdit(null)}
            section={section('platforms', ['meta', 'tiktok', 'google', 'snapchat', 'googleOffline'], validatePlatforms)}
          />
          <PurchaseMomentCard t={t} set={set} section={section('moment', ['purchaseAt', 'serverSide'])} />
          <ConversionSignalsCard t={t} set={set} section={section('signals', ['confirmedOrders', 'onlinePaidOrders', 'deliveredOrders'])} />
          <StoreEventsCard t={t} set={set} section={section('events', ['events'])} />
          <TrackingHealthCard t={t} onOpenRecentEvents={openRecentEvents} />
          <IphoneReadinessCard t={t} set={set} storeLink={address} section={section('iphone', ['domainVerified', 'eventsPrioritized'])} />
          <ProductFeedCard storeLink={storeLink} />
        </div>
      )}
    </div>
  );
};
