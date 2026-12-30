import { canEdit } from '@/lib/permissions';
import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock, ShoppingBag, X } from 'lucide-react';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { StatusNote } from '@/components/data-table/status-note';
import { ChatBubble } from '@/components/messages/ChatBubble';
import { ChatComposer } from '@/components/messages/ChatComposer';
import { ChannelIcon, CHANNEL_LABEL, contactLabel } from '@/components/messages/ChannelIcon';
import type { OrderFromChat } from '@/components/orders/use-order-customer';
import { usePresence } from '@/hooks/use-presence';
import { fetchThread, markRead, type Conversation } from '@/lib/api/inbox-api';
import { useLastSeen } from '@/lib/last-seen';
import { observeSize } from '@/lib/observe-size';
import { cairoFormat } from '@/lib/order-dates';

const dayFmt = cairoFormat({ day: '2-digit', month: '2-digit', year: 'numeric' });
const dayName = (at: string) => {
  const day = dayFmt.format(new Date(at));
  if (day === dayFmt.format(new Date())) return 'اليوم';
  return day === dayFmt.format(new Date(Date.now() - 86_400_000)) ? 'أمس' : day;
};

/** One chat in a window of its own (owner, 2026-12-26), the whole screen on a phone. */
export function ChatWindow({ conversation, onClose }: { conversation: Conversation | undefined; onClose: () => void }) {
  const presence = usePresence(conversation);
  const navigate = useNavigate();
  if (!presence.mounted) return null;
  const c = presence.value;
  // A new order starts with this chat's customer; the merchant picks the products and saves.
  const newOrder = () => {
    const fromChat: OrderFromChat = { phone: c.phone ?? '', name: c.contactName ?? '', source: c.kind === 'whatsapp' ? 'whatsapp' : 'direct' };
    navigate('/orders/new', { state: { fromChat } });
  };
  return (
    <ModalOverlay onClose={onClose}>
      <div data-state={presence.state} onClick={onClose} className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center md:p-4 z-[100] backdrop-blur-sm">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="chat-title"
          data-state={presence.state}
          onClick={(e) => e.stopPropagation()}
          className="motion-dialog flex flex-col w-full md:max-w-2xl h-dvh max-md:!max-h-none max-md:!max-w-none md:h-[min(46rem,calc(100dvh-2rem))] bg-[var(--c-surface)] md:rounded-surface md:border border-[var(--c-line)] shadow-2xl overflow-hidden"
        >
          <div className="shrink-0 px-3 py-2.5 border-b border-[var(--c-line)] flex items-center gap-2.5 bg-[var(--c-brand-soft)]">
            <span className="w-9 h-9 shrink-0 rounded-icon bg-[var(--c-surface)] border border-[var(--c-line)] flex items-center justify-center">
              <ChannelIcon kind={c.kind} />
            </span>
            <div className="min-w-0 flex-1">
              <h3 id="chat-title" className="text-sm font-bold text-[var(--c-text)] truncate">
                {contactLabel(c)}
              </h3>
              <p className="text-[11px] text-[var(--c-text-2)] truncate">
                {CHANNEL_LABEL[c.kind]} - {c.channelName}
                {c.phone && c.contactName && (
                  <>
                    {' - '}
                    <span dir="ltr">{c.phone}</span>
                  </>
                )}
              </p>
            </div>
            {canEdit('orders') && (
              <button
                type="button"
                onClick={newOrder}
                className="motion-micro motion-press shrink-0 inline-flex items-center gap-1.5 h-9 px-3 rounded-control text-xs border border-[var(--c-brand)] text-[var(--c-brand)] bg-[var(--c-surface)] hover:bg-[var(--c-brand-soft)] cursor-pointer"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                إنشاء طلب
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="motion-micro w-9 h-9 shrink-0 rounded-icon bg-[var(--c-surface)] hover:bg-[var(--c-brand-soft)] border border-[var(--c-line-strong)] flex items-center justify-center text-[var(--c-text)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <Chat key={c.id} conversation={c} />
        </div>
      </div>
    </ModalOverlay>
  );
}

const Chat: React.FC<{ conversation: Conversation }> = ({ conversation: c }) => {
  // Only this chat's own events read the thread again; the server announces every change.
  const thread = useLastSeen(`thread:${c.id}`, () => fetchThread(c.id), { areas: [`thread:${c.id}`] });
  const box = useRef<HTMLDivElement>(null);

  // Opening a chat clears its unread count and this member's own notices of it, also when another
  // member read the chat first; the list follows through the live event.
  useEffect(() => {
    void markRead(c.id).catch(() => undefined);
  }, [c.id, c.lastAt, c.unread]);

  // The newest message stays in view, also as pictures take their size, and never pulls the
  // merchant away from older messages being read.
  const atEnd = useRef(true);
  const toEnd = () => {
    const el = box.current;
    if (el && atEnd.current) el.scrollTop = el.scrollHeight;
  };
  useEffect(toEnd, [thread.data]);
  // The room for messages shrinks when a phone's keyboard opens or the text box grows.
  useEffect(() => (box.current ? observeSize(box.current, toEnd) : undefined), []);

  let day = '';
  return (
    <>
      <div
        ref={box}
        onScroll={(e) => {
          const el = e.currentTarget;
          atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
        }}
        className="flex-1 min-h-0 overflow-y-auto bg-[var(--c-surface-2)] p-3 space-y-1.5"
      >
        {!thread.data ? (
          <div className="flex justify-center py-6">{thread.error ? <p className="text-xs text-rose-700">{thread.error}</p> : <DotsSpinner />}</div>
        ) : (
          thread.data.map((m) => {
            const name = dayName(m.createdAt);
            const first = name !== day;
            day = name;
            return (
              <React.Fragment key={m.id}>
                {first && (
                  <div className="flex justify-center py-1">
                    <span className="px-2.5 py-1 rounded-badge border border-[var(--c-line)] bg-[var(--c-surface)] text-[11px] text-[var(--c-text-2)]">{name}</span>
                  </div>
                )}
                <ChatBubble message={m} onSized={toEnd} />
              </React.Fragment>
            );
          })
        )}
      </div>
      <div className="shrink-0 border-t border-[var(--c-line)] p-2.5 space-y-2">
        {c.canReply ? (
          <>
            {c.humanAgent && <StatusNote tone="info" icon={Clock} text="مرّ أكثر من 24 ساعة على آخر رسالة من العميل. يصل الرد الذي يكتبه أحد أفراد الفريق خلال 7 أيام من رسالته." />}
            <ChatComposer conversation={c} />
          </>
        ) : (
          <StatusNote
            tone="waiting"
            icon={Clock}
            text={
              c.kind === 'whatsapp'
                ? 'مرّ أكثر من 24 ساعة على آخر رسالة من العميل، لذلك لا يسمح ميتا بالرد الآن. يمكن الرد فور وصول رسالة جديدة منه.'
                : 'مرّت 7 أيام على آخر رسالة من العميل، لذلك لا يسمح ميتا بالرد الآن. يمكن الرد فور وصول رسالة جديدة منه.'
            }
          />
        )}
      </div>
    </>
  );
};
