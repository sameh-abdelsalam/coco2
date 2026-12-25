import React from 'react';
import { FileText, Link2, MessageSquareCheck, SlidersHorizontal } from 'lucide-react';
import { useSettingsDraft } from '@/lib/settings-draft';
import { currentUser } from '@/lib/api/session';
import { Card } from '@/components/ui/card';
import { PageTabs } from '@/components/common/PageTabs';
import { ConfirmationSettings } from '@/components/settings/ConfirmationSettings';
import type { ConfirmWay } from '@/components/settings/confirmation/confirm-ways';

export type ConfirmTab = 'connect' | 'settings' | 'templates';

// Owner 2026-12-10: the number, the sending settings, and the messages with Meta's review each on its own tab.
const TABS = [
  { id: 'connect', to: '/confirmation', label: 'الربط', icon: Link2 },
  { id: 'settings', to: '/confirmation/settings', label: 'الإعدادات', icon: SlidersHorizontal },
  { id: 'templates', to: '/confirmation/templates', label: 'القوالب', icon: FileText },
] as const;

/**
 * «تأكيد الطلبات» in the side menu (owner, 2026-12-06): linking the store's WhatsApp for
 * confirmations, the messages, the rules and the log, in one place apart from the inbox channels.
 */
export const ConfirmationPage: React.FC<{ way?: ConfirmWay; tab: ConfirmTab }> = ({ way, tab }) => {
  // Saving these settings is the owner's (the API refuses others), as it was in Settings.
  if (currentUser()?.role !== 'owner')
    return (
      <Card icon={MessageSquareCheck} title="تأكيد الطلبات" description="ربط واتساب للتأكيد ورسائله وقواعده.">
        <p className="text-xs text-[var(--c-text-2)]">تأكيد الطلبات متاح لمالك المتجر فقط.</p>
      </Card>
    );
  return (
    <div className="space-y-3 pb-8">
      <PageTabs tabs={TABS} active={tab} label="أقسام تأكيد الطلبات" />
      <ConfirmationBody way={way} tab={tab} />
    </div>
  );
};

/** One part of the order confirmation with its draft: a tab of its page, and a part of the guided setup's step. */
export const ConfirmationBody: React.FC<{ way?: ConfirmWay; tab: ConfirmTab; inSetup?: boolean }> = ({ way, tab, inSetup }) => {
  const { saved, draft, setDraft, partOf } = useSettingsDraft();
  return (
    <ConfirmationSettings
      c={draft.confirmation}
      was={saved}
      set={(p) => setDraft((d) => ({ ...d, confirmation: { ...d.confirmation, ...p } }))}
      storeName={draft.store.name}
      section={partOf('confirmation')}
      wa={draft.waMessages}
      setWa={(p) => setDraft((d) => ({ ...d, waMessages: { ...d.waMessages, ...p } }))}
      waSection={partOf('waMessages')}
      way={way}
      tab={tab}
      inSetup={inSetup}
    />
  );
};
