import React from 'react';
import { useNavigate } from 'react-router-dom';
import { MessagesSquare, PlugZap } from 'lucide-react';
import { cn } from 'cn';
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
  const navigate = useNavigate();
  const isOwner = currentUser()?.role === 'owner';
  const active = isOwner && page === 'messages/channels' ? 'messages/channels' : 'messages';

  return (
    <div className="space-y-3 pb-4 w-full max-w-full">
      {isOwner && (
        <nav aria-label="أقسام الرسائل" className="flex gap-1.5">
          {TABS.map((t) => {
            const sel = t.id === active;
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => navigate(t.to)}
                aria-current={sel ? 'page' : undefined}
                className={cn(
                  'motion-micro inline-flex items-center gap-1.5 px-3 py-2 rounded-control text-xs font-bold border cursor-pointer shadow-2xs',
                  sel ? 'bg-[#0F9D58] text-white border-[#0F9D58]' : 'bg-white text-[#333333] border-[#C8C8C8] hover:bg-[#EAF7F0]',
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </nav>
      )}
      {active === 'messages' ? <ConversationsView /> : <ChannelsView />}
    </div>
  );
};
