import React from 'react';
import { MessageSquareCheck } from 'lucide-react';
import { useSettingsDraft } from '@/lib/settings-draft';
import { currentUser } from '@/lib/api/session';
import { Card } from '@/components/ui/card';
import { ConfirmationSettings } from '@/components/settings/ConfirmationSettings';
import type { ConfirmWay } from '@/components/settings/confirmation/confirm-ways';

/**
 * «تأكيد الطلبات التلقائي» in the side menu (owner, 2026-12-06): linking the store's WhatsApp for
 * confirmations, the messages, the rules and the log, in one place apart from the inbox channels.
 */
export const ConfirmationPage: React.FC<{ way?: ConfirmWay }> = ({ way }) => {
  const { draft, setDraft, partOf } = useSettingsDraft();
  // Saving these settings is the owner's (the API refuses others), as it was in Settings.
  if (currentUser()?.role !== 'owner')
    return (
      <Card icon={MessageSquareCheck} title="تأكيد الطلبات التلقائي" description="ربط واتساب للتأكيد ورسائله وقواعده.">
        <p className="text-xs text-[#555555]">تأكيد الطلبات متاح لمالك المتجر فقط.</p>
      </Card>
    );
  return (
    <div className="space-y-3 pb-8">
      <ConfirmationSettings
        c={draft.confirmation}
        set={(p) => setDraft((d) => ({ ...d, confirmation: { ...d.confirmation, ...p } }))}
        storeName={draft.store.name}
        section={partOf('confirmation')}
        wa={draft.waMessages}
        setWa={(p) => setDraft((d) => ({ ...d, waMessages: { ...d.waMessages, ...p } }))}
        waSection={partOf('waMessages')}
        way={way}
      />
    </div>
  );
};
