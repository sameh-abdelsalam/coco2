import React from 'react';
import { History, MessagesSquare } from 'lucide-react';
import { PageTabs } from '@/components/common/PageTabs';
import { ConnectFirst } from '@/components/common/NeedsConnection';
import { ConversationsView } from '@/components/messages/ConversationsView';
import { MessageLogCard } from '@/components/settings/confirmation/MessageLogCard';
import { META_AGE, fetchChannels } from '@/lib/api/inbox-api';
import { currentUser } from '@/lib/api/session';
import { useLastSeen } from '@/lib/last-seen';

const TABS = [
  { id: 'messages', to: '/messages', label: 'المحادثات', icon: MessagesSquare },
  { id: 'messages/log', to: '/messages/log', label: 'سجل رسائل واتساب', icon: History, about: 'كل رسالة واتساب أرسلها المتجر للعملاء: وقتها، ولمن، وهل وصلت.' },
] as const;

/**
 * «رسائل العملاء» (docs/15): the chats and, for the owner, the log of the WhatsApp messages the store
 * sent. Its channels and automatic replies are in the settings (owner, 2027-01-02).
 */
export const MessagesPage: React.FC<{ page: string }> = ({ page }) => {
  const isOwner = currentUser()?.role === 'owner';
  const active = isOwner && page === 'messages/log' ? page : 'messages';
  // With nothing connected the owner is sent to link a number (the list stays for chats already kept).
  const channels = useLastSeen('meta-channels', () => (isOwner ? fetchChannels() : Promise.resolve(null)), { areas: ['meta'], maxAge: META_AGE }).data;

  return (
    <div className="space-y-3 pb-4 w-full max-w-full">
      {isOwner && <PageTabs tabs={TABS} active={active} label="أقسام الرسائل" />}
      {channels?.length === 0 && <ConnectFirst text="يجب ربط رقم واتساب أو صفحة فيسبوك أولًا للتمكن من استقبال رسائل العملاء." to="/settings/whatsapp" label="ربط رقم واتساب" />}
      {active === 'messages' ? <ConversationsView /> : <MessageLogCard />}
    </div>
  );
};
