import React from 'react';
import { MessagesSquare, PlugZap } from 'lucide-react';
import { PageTabs } from '@/components/common/PageTabs';
import { ConversationsView } from '@/components/messages/ConversationsView';
import { ChannelsView } from '@/components/messages/ChannelsView';
import { currentUser } from '@/lib/api/session';

const TABS = [
  { id: 'messages', to: '/messages', label: 'المحادثات', icon: MessagesSquare },
  { id: 'messages/channels', to: '/messages/channels', label: 'القنوات', icon: PlugZap },
] as const;

/**
 * «الرسائل» (docs/15): the chats and, for the owner, the channels that bring them, in one page so
 * the merchant never looks elsewhere to connect a channel (owner, 2026-12-05).
 */
export const MessagesPage: React.FC<{ page: string }> = ({ page }) => {
  const isOwner = currentUser()?.role === 'owner';
  const active = isOwner && page === 'messages/channels' ? 'messages/channels' : 'messages';

  return (
    <div className="space-y-3 pb-4 w-full max-w-full">
      {isOwner && <PageTabs tabs={TABS} active={active} label="أقسام الرسائل" />}
      {active === 'messages' ? <ConversationsView /> : <ChannelsView />}
    </div>
  );
};
