import React from 'react';
import { META_AGE } from '@/lib/api/inbox-api';
import { Bot, MessagesSquare } from 'lucide-react';
import { CommentReplyCard } from '@/components/messages/CommentReplyCard';
import { PostRepliesCard } from '@/components/messages/PostRepliesCard';
import { PageTabs } from '@/components/common/PageTabs';
import { ConversationsView } from '@/components/messages/ConversationsView';
import { ConnectFirst } from '@/components/common/NeedsConnection';
import { fetchChannels } from '@/lib/api/inbox-api';
import { currentUser } from '@/lib/api/session';
import { useLastSeen } from '@/lib/last-seen';

const TABS = [
  { id: 'messages', to: '/messages', label: 'المحادثات', icon: MessagesSquare },
  { id: 'messages/auto-reply', to: '/messages/auto-reply', label: 'الرد التلقائي', icon: Bot },
] as const;

/**
 * «الرسائل» (docs/15): the chats and, for the owner, the automatic replies. The channels that bring
 * the chats are connected in «ربط القنوات» (owner, 2026-12-10).
 */
export const MessagesPage: React.FC<{ page: string }> = ({ page }) => {
  const isOwner = currentUser()?.role === 'owner';
  const active = isOwner && page === 'messages/auto-reply' ? page : 'messages';
  // With nothing connected the owner is sent to «ربط القنوات» (the list stays for chats already kept).
  const channels = useLastSeen('meta-channels', () => (isOwner ? fetchChannels() : Promise.resolve(null)), { areas: ['meta'], maxAge: META_AGE }).data;

  return (
    <div className="space-y-3 pb-4 w-full max-w-full">
      {isOwner && <PageTabs tabs={TABS} active={active} label="أقسام الرسائل" />}
      {channels?.length === 0 && <ConnectFirst text="لا توجد قناة مربوطة، فلا تصل رسائل العملاء. اربط واتساب أو فيسبوك وإنستجرام من «ربط القنوات»." />}
      {active === 'messages' && <ConversationsView />}
      {active === 'messages/auto-reply' && (
        <>
          <CommentReplyCard />
          <PostRepliesCard />
        </>
      )}
    </div>
  );
};
