import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, BarChart3, Link2, Megaphone } from 'lucide-react';
import type { Tracking } from '@/components/settings/tracking/tracking-config';
import { PageTabs } from '@/components/common/PageTabs';
import { useSettingsDraft } from '@/lib/settings-draft';
import { currentUser } from '@/lib/api/session';
import { storeAddress, useStoreDomain } from '@/lib/api/domain-api';
import { Card } from '@/components/ui/card';
import { TrackingHealthCard } from '@/components/settings/tracking/TrackingHealthCard';
import { AdReturnsCard } from '@/components/settings/tracking/AdReturnsCard';
import { AudiencesCard } from '@/components/settings/tracking/AudiencesCard';
import { OrderSourcesCard } from '@/components/settings/tracking/OrderSourcesCard';
import { CampaignLinkCard } from '@/components/settings/tracking/CampaignLinkCard';
import { RecentEventsCard } from '@/components/settings/tracking/RecentEventsCard';
import { TrackingOverviewCard } from '@/components/settings/tracking/TrackingOverviewCard';
import { CampaignPerformanceCard, CampaignSpendCard } from '@/components/settings/tracking/CampaignPerformanceCard';
import { WeeklyReportCard } from '@/components/settings/tracking/WeeklyReportCard';

const ADS_TABS = [
  { id: 'events', to: '/ads/events', label: 'الأحداث والتتبع', icon: Activity },
  { id: 'links', to: '/ads/links', label: 'روابط الحملات', icon: Link2 },
  { id: 'performance', to: '/ads/performance', label: 'أداء الإعلانات', icon: BarChart3 },
] as const;

/** The pages of the «الإعلانات» section in the side menu (owner, 2026-12-06): the reports, the links and what was sent; the platforms and their settings are in the settings (owner, 2027-01-02). */
export type AdsPageId = 'performance' | 'links' | 'events';

/**
 * One ads page. Every card saves itself (one save per container) into the store settings' tracking
 * group; every figure is counted on the server (`/admin/ads/*`), never from every order in the browser.
 */
export const AdsPage: React.FC<{ page: AdsPageId }> = ({ page }) => {
  const navigate = useNavigate();
  const { draft, setDraft } = useSettingsDraft();
  const { domain } = useStoreDomain();
  const address = storeAddress(draft.store.link, domain);
  // Changes when the spend card saves, so the performance card reads its figures again.
  const [spentAt, setSpentAt] = useState(0);
  const t = draft.tracking;
  const set = (p: Partial<Tracking>) => setDraft((d) => ({ ...d, tracking: { ...d.tracking, ...p } }));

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
            <AdReturnsCard reloadKey={spentAt} />
            <AudiencesCard />
            <OrderSourcesCard />
            <WeeklyReportCard />
          </>
        )}
        {page === 'links' && <CampaignLinkCard storeLink={address} />}
        {page === 'events' && (
          <>
            <TrackingHealthCard t={t} onOpenRecentEvents={openRecentEvents} />
            <div id="recent-tracking-events">
              <RecentEventsCard onFixPlatform={(platform) => navigate(`/settings/platforms?platform=${platform}`)} />
            </div>
          </>
        )}
      </div>
    </div>
  );
};
