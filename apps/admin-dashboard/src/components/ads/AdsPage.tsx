import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Megaphone } from 'lucide-react';
import type { AdPlatform } from '@/lib/settings-store';
import type { FieldErrors } from '@/components/common/form';
import type { Tracking } from '@/components/settings/tracking/tracking-config';
import { useSettingsDraft } from '@/lib/settings-draft';
import { currentUser } from '@/lib/api/session';
import { storeAddress, useStoreDomain } from '@/lib/api/domain-api';
import { Card } from '@/components/ui/card';
import { StatusNote } from '@/components/data-table/status-note';
import { PlatformsCard } from '@/components/settings/tracking/PlatformsCard';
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
import { MetaAdsConnectCard } from '@/components/settings/tracking/MetaAdsConnectCard';
import { MetaAudiencesCard } from '@/components/settings/tracking/MetaAudiencesCard';
import { MetaCatalogCard } from '@/components/settings/tracking/MetaCatalogCard';

/** The pages of the «الإعلانات» section in the side menu (owner, 2026-12-06): everything about ads in one place. */
export type AdsPageId = 'performance' | 'links' | 'platforms' | 'audiences' | 'events';

const PLATFORM_NAMES: Record<AdPlatform, string> = { meta: 'ميتا', tiktok: 'تيك توك', google: 'جوجل', snapchat: 'سناب شات' };

/**
 * One ads page. Every card saves itself (one save per container) into the store settings' tracking
 * group; every figure is counted on the server (`/admin/ads/*`), never from every order in the browser.
 */
export const AdsPage: React.FC<{ page: AdsPageId }> = ({ page }) => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { saved, draft, setDraft, errors, show, partOf } = useSettingsDraft();
  const { domain } = useStoreDomain();
  const address = storeAddress(draft.store.link, domain);
  // Changes when the spend card saves, so the performance card reads its figures again.
  const [spentAt, setSpentAt] = useState(0);
  const t = draft.tracking;
  const set = (p: Partial<Tracking>) => setDraft((d) => ({ ...d, tracking: { ...d.tracking, ...p } }));
  const section = partOf('tracking');

  // Saving tracking settings is the owner's (the API refuses others), as it was in Settings.
  if (currentUser()?.role !== 'owner')
    return (
      <Card icon={Megaphone} title="الإعلانات" description="تقارير الإعلانات وربط المنصات والتتبع.">
        <p className="text-xs text-[#555555]">الإعلانات متاحة لمالك المتجر فقط.</p>
      </Card>
    );

  const validatePlatforms = () => {
    const e: FieldErrors = {};
    (['meta', 'tiktok', 'google', 'snapchat'] as const).forEach((k) => {
      if (t[k].enabled && !t[k].id) e['tracking-' + k] = `اكتب معرّف البكسل لمنصة ${PLATFORM_NAMES[k]} أو أوقف تتبعها.`;
    });
    return show(e);
  };
  const openRecentEvents = () => requestAnimationFrame(() => document.getElementById('recent-tracking-events')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  // A failing platform in the recent events opens that platform on the platforms page.
  const openPlatform = (params.get('platform') as AdPlatform | null) ?? null;

  return (
    <div key={page} className="space-y-3 pb-8">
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
      {page === 'platforms' && (
        <>
          <StatusNote
            tone="info"
            text="طريقتان للربط: الربط المعتمد من Meta بتسجيل دخول واحد يضبط كل شيء تلقائيًا، ويُلزم لتقارير المصروف والجماهير والكتالوج. الربط اليدوي يُكتب فيه معرّف البكسل ومفتاح الأحداث لكل منصة، ويكفي لإرسال أحداث الشراء فقط."
          />
          <MetaAdsConnectCard manualMeta={!!saved.tracking.meta.id && saved.tracking.meta.source !== 'meta'} />
          <PlatformsCard
            errors={errors}
            t={t}
            set={set}
            openPlatform={openPlatform}
            onPlatformOpened={() => setParams({}, { replace: true })}
            section={section('platforms', ['meta', 'tiktok', 'google', 'snapchat', 'googleOffline'], validatePlatforms)}
          />
        </>
      )}
      {page === 'audiences' && (
        <>
          <MetaAudiencesCard />
          <MetaCatalogCard />
          <ProductFeedCard storeLink={draft.store.link} />
        </>
      )}
      {page === 'events' && (
        <>
          <PurchaseMomentCard t={t} set={set} section={section('moment', ['purchaseAt', 'serverSide'])} />
          <ConversionSignalsCard t={t} set={set} section={section('signals', ['confirmedOrders', 'onlinePaidOrders', 'deliveredOrders'])} />
          <StoreEventsCard t={t} set={set} section={section('events', ['events'])} />
          <TrackingHealthCard t={t} onOpenRecentEvents={openRecentEvents} />
          <IphoneReadinessCard t={t} set={set} storeLink={address} section={section('iphone', ['domainVerified', 'eventsPrioritized'])} />
          <div id="recent-tracking-events">
            <RecentEventsCard onFixPlatform={(platform) => navigate(`/ads/platforms?platform=${platform}`)} />
          </div>
        </>
      )}
    </div>
  );
};
