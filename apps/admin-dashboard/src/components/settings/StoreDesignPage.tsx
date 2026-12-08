import { useState } from 'react';
import { Copy, History, PanelsTopLeft, Sparkles } from 'lucide-react';
import { PageTabs } from '@/components/common/PageTabs';
import { LandingPagesPage } from '@/components/landing/LandingPagesPage';
import { fetchSubscription } from '@/lib/api/subscription-api';
import { useLastSeen } from '@/lib/last-seen';
import { AiToolsCard } from './AiToolsCard';
import { DesignHistoryCard } from './DesignHistoryCard';
import { StoreDesignOffer } from './StoreDesignOffer';

const TABS = [
  { id: 'ai', to: '/design/ai', label: 'التصميم بالذكاء الاصطناعي', icon: Sparkles },
  { id: 'history', to: '/design/history', label: 'سجل التعديلات', icon: History },
  { id: 'landing', to: '/design/landing', label: 'صفحات الهبوط', icon: PanelsTopLeft },
  { id: 'request', to: '/design/request', label: 'تصميم مثل متجر يعجبك', icon: Copy },
] as const;

/** «تصميم المتجر» (owner, 2026-12-09): its parts as tabs, each at /design/<tab>. */
export function StoreDesignPage({ tab }: { tab?: string }) {
  const active = TABS.find((t) => t.id === tab)?.id ?? 'ai';
  const sub = useLastSeen('subscription', fetchSubscription);
  const [version, setVersion] = useState(0);

  return (
    <div className="space-y-3 pb-8 w-full max-w-full">
      <PageTabs tabs={TABS} active={active} label="أقسام تصميم المتجر" />
      <div key={active} className="space-y-3">
        {active === 'ai' && <AiToolsCard subscribed={!!sub.data?.active} />}
        {active === 'history' && <DesignHistoryCard version={version} onChanged={() => setVersion((v) => v + 1)} />}
        {active === 'landing' && <LandingPagesPage />}
        {active === 'request' && <StoreDesignOffer />}
      </div>
    </div>
  );
}
