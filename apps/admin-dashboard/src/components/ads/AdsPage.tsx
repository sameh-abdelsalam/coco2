import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, BarChart3, Link2, Megaphone, UsersRound } from 'lucide-react';
import { PageTabs } from '@/components/common/PageTabs';
import { isConnected, PLATFORMS, type Tracking } from '@/components/settings/tracking/tracking-config';
import { ConnectFirst, NeedsConnection } from '@/components/common/NeedsConnection';
import { useSettingsDraft } from '@/lib/settings-draft';
import { currentUser } from '@/lib/api/session';
import { storeAddress, useStoreDomain } from '@/lib/api/domain-api';
import { Card } from '@/components/ui/card';
import { PurchaseMomentCard } from '@/components/settings/tracking/PurchaseMomentCard';
import { TrackingHealthCard } from '@/components/settings/tracking/TrackingHealthCard';
import { AdReturnsCard } from '@/components/settings/tracking/AdReturnsCard';
import { AudiencesCard } from '@/components/settings/tracking/AudiencesCard';
import { OrderSourcesCard } from '@/components/settings/tracking/OrderSourcesCard';
import { CampaignLinkCard } from '@/components/settings/tracking/CampaignLinkCard';
import { IphoneReadinessCard } from '@/components/settings/tracking/IphoneReadinessCard';
import { ProductFeedCard } from '@/components/settings/tracking/ProductFeedCard';
import { RecentEventsCard } from '@/components/settings/tracking/RecentEventsCard';
import { TrackingOverviewCard } from '@/components/settings/tracking/TrackingOverviewCard';
import { ConversionSignalsCard, StoreEventsCard } from '@/components/settings/tracking/ConversionSignalsCard';
import { CampaignPerformanceCard, CampaignSpendCard } from '@/components/settings/tracking/CampaignPerformanceCard';
import { WeeklyReportCard } from '@/components/settings/tracking/WeeklyReportCard';
import { MetaAudiencesCard } from '@/components/settings/tracking/MetaAudiencesCard';
import { MetaCatalogCard } from '@/components/settings/tracking/MetaCatalogCard';

const ADS_TABS = [
  { id: 'events', to: '/ads/events', label: 'الأحداث والتتبع', icon: Activity },
  { id: 'audiences', to: '/ads/audiences', label: 'الجماهير والكتالوج', icon: UsersRound },
  { id: 'links', to: '/ads/links', label: 'روابط الحملات', icon: Link2 },
  { id: 'performance', to: '/ads/performance', label: 'أداء الإعلانات', icon: BarChart3 },
] as const;

/** The pages of the «الإعلانات» section in the side menu (owner, 2026-12-06): everything about ads in one place. */
export type AdsPageId = 'performance' | 'links' | 'audiences' | 'events';

/**
 * One ads page. Every card saves itself (one save per container) into the store settings' tracking
 * group; every figure is counted on the server (`/admin/ads/*`), never from every order in the browser.
 */
export const AdsPage: React.FC<{ page: AdsPageId }> = ({ page }) => {
  const navigate = useNavigate();
  const { draft, setDraft, partOf } = useSettingsDraft();
  const { domain } = useStoreDomain();
  const address = storeAddress(draft.store.link, domain);
  // Changes when the spend card saves, so the performance card reads its figures again.
  const [spentAt, setSpentAt] = useState(0);
  const t = draft.tracking;
  const set = (p: Partial<Tracking>) => setDraft((d) => ({ ...d, tracking: { ...d.tracking, ...p } }));
  const section = partOf('tracking');
  const anyPlatform = PLATFORMS.some((p) => isConnected(t[p.key]));

  // Saving tracking settings is the owner's (the API refuses others), as it was in Settings.
  if (currentUser()?.role !== 'owner')
    return (
      <Card icon={Megaphone} title="الإعلانات" description="تقارير الإعلانات وربط المنصات والتتبع.">
        <p className="text-xs text-[var(--c-text-2)]">الإعلانات متاحة لمالك المتجر فقط.</p>
      </Card>
    );

  const openRecentEvents = () => requestAnimationFrame(() => document.getElementById('recent-tracking-events')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));

  return (
    <div className="space-y-3 pb-8">
      <PageTabs tabs={ADS_TABS} active={page} label="أقسام الإعلانات والتتبع" />
      <div key={page} className="space-y-3">
        {page === 'performance' && (
          <>
            <TrackingOverviewCard t={t} set={set} />
            <CampaignPerformanceCard t={t} set={set} reloadKey={spentAt} />
            <CampaignSpendCard onSaved={() => setSpentAt(Date.now())} />
            <AdReturnsCard t={t} set={set} section={section('spend', ['spend'])} />
            <AudiencesCard />
            <OrderSourcesCard />
            <WeeklyReportCard />
          </>
        )}
        {page === 'links' && <CampaignLinkCard storeLink={address} />}
        {page === 'audiences' && (
          <>
            <MetaAudiencesCard />
            <MetaCatalogCard />
            <ProductFeedCard storeLink={draft.store.link} />
          </>
        )}
        {page === 'events' && (
          <>
            {!anyPlatform && <ConnectFirst text="إعدادات الأحداث مقفولة لأنه لا توجد منصة إعلانات مربوطة. اربط منصة واحدة على الأقل من «ربط القنوات»." />}
            <NeedsConnection ok={anyPlatform}>
              <PurchaseMomentCard t={t} set={set} section={section('moment', ['purchaseAt', 'serverSide'])} />
              <ConversionSignalsCard t={t} set={set} section={section('signals', ['confirmedOrders', 'onlinePaidOrders', 'deliveredOrders'])} />
              <StoreEventsCard t={t} set={set} section={section('events', ['events'])} />
            </NeedsConnection>
            <TrackingHealthCard t={t} onOpenRecentEvents={openRecentEvents} />
            <NeedsConnection ok={anyPlatform}>
              <IphoneReadinessCard t={t} set={set} storeLink={address} section={section('iphone', ['domainVerified', 'eventsPrioritized'])} />
            </NeedsConnection>
            <div id="recent-tracking-events">
              <RecentEventsCard onFixPlatform={(platform) => navigate(`/channels?platform=${platform}`)} />
            </div>
          </>
        )}
      </div>
    </div>
  );
};
