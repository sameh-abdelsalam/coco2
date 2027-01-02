import { useState } from 'react';
import { Copy, FileText, Sparkles } from 'lucide-react';
import { PageTabs } from '@/components/common/PageTabs';
import { LandingPagesPage } from '@/components/landing/LandingPagesPage';
import { fetchSubscription } from '@/lib/api/subscription-api';
import { useLastSeen } from '@/lib/last-seen';
import { AiToolsCard } from './AiToolsCard';
import { DesignHistoryCard } from './DesignHistoryCard';
import { StoreDesignOffer } from './StoreDesignOffer';

const TABS = [
  { id: 'ai', to: '/design/ai', label: 'التصميم بالذكاء الاصطناعي', icon: Sparkles },
  { id: 'landing', to: '/design/landing', label: 'صفحات الهبوط', icon: FileText, about: 'صفحة لكل منتج أو حملة، بتصميم حر ونموذج الطلب داخلها، على رابط متجرك.' },
  { id: 'request', to: '/design/request', label: 'تصميم مثل متجر يعجبك', icon: Copy, about: 'اطلب تصميمًا مثل متجر يعجبك.' },
] as const;

/**
 * «تصميم المتجر» (owner, 2027-01-02): its three parts as tabs, each at /design/<tab>: the AI link with
 * the designs it made, the landing pages, and a design like a store the merchant likes.
 */
export function StoreDesignPage({ tab }: { tab?: string }) {
  const active = TABS.find((t) => t.id === tab)?.id ?? 'ai';
  const sub = useLastSeen('subscription', fetchSubscription, { areas: ['subscription'] });
  const [version, setVersion] = useState(0);

  return (
    <div className="space-y-3 pb-8 w-full max-w-full">
      <PageTabs tabs={TABS} active={active} label="أقسام تصميم المتجر" />
      <div key={active} className="space-y-3">
        {active === 'ai' && (
          <>
            {/* Locked only when the store is known to have no subscription; the API refuses anyway. */}
            <AiToolsCard subscribed={sub.data?.active ?? true} />
            <DesignHistoryCard version={version} onChanged={() => setVersion((v) => v + 1)} />
          </>
        )}
        {active === 'landing' && <LandingPagesPage />}
        {active === 'request' && <StoreDesignOffer />}
      </div>
    </div>
  );
}
