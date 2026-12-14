import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Clock, MessagesSquare, SendHorizontal, ShoppingBag } from 'lucide-react';
import { cn } from 'cn';
import { Card } from '@/components/ui/card';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { StatusNote } from '@/components/data-table/status-note';
import { TablePagination } from '@/components/common/table-pagination';
import { textareaCls } from '@/components/common/form';
import { ChannelIcon, CHANNEL_LABEL } from '@/components/messages/ChannelIcon';
import { fetchConversations, fetchThread, inboxChanged, lastInboxChange, markRead, sendReply, type ChatMessage, type Conversation } from '@/lib/api/inbox-api';
import { errorMessage } from '@/lib/api/client';
import { useLastSeen } from '@/lib/last-seen';
import { notify } from '@/lib/notify';
import type { OrderFromChat } from '@/components/orders/use-order-customer';
import { cairoFormat } from '@/lib/order-dates';
import { DateLines } from '@/components/common/DateLines';

const timeFmt = cairoFormat({ timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', hour: 'numeric', minute: '2-digit' });
const MAX_REPLY = 1000;

/** Counts the live inbox events about one chat (or any chat when no id is given). */
function useInboxTick(conversationId?: string) {
  const [tick, setTick] = useState(0);
  useEffect(
    () =>
      inboxChanged.subscribe(() => {
        const changed = lastInboxChange.conversationId;
        if (!conversationId || !changed || changed === conversationId) setTick((n) => n + 1);
      }),
    [conversationId],
  );
  return tick;
}

const contactLabel = (c: Conversation) => c.contactName || c.phone || `عميل ${CHANNEL_LABEL[c.kind]}`;

const STATUS_TEXT: Record<ChatMessage['status'], string> = { received: '', queued: 'جارٍ الإرسال', sent: 'أُرسلت', delivered: 'وصلت', read: 'قُرئت', failed: 'لم تصل' };

/** The «المحادثات» tab: every chat of every channel, newest first, and the open chat with its reply box. */
export const ConversationsView: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const openId = params.get('c') ?? '';
  const [page, setPage] = useState(1);
  const tick = useInboxTick();
  const list = useLastSeen(`inbox:${page}`, () => fetchConversations(page), tick);
  // The open chat stays open when new chats push it off the page shown.
  const [kept, setKept] = useState<Conversation>();
  const found = list.data?.data.find((c) => c.id === openId);
  if (found && found !== kept) setKept(found);
  const open = found ?? (kept?.id === openId ? kept : undefined);

  const choose = (c: Conversation) => {
    setKept(c);
    setParams({ c: c.id }, { replace: true });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[22rem_1fr] gap-3 items-start">
      <Card icon={MessagesSquare} title="المحادثات" description="رسائل واتساب وماسنجر وإنستجرام في مكان واحد، الأحدث أولًا." bodyClassName="p-0">
        {!list.data ? (
          <div className="flex justify-center py-6">{list.error ? <p className="text-xs text-rose-700">{list.error}</p> : <DotsSpinner />}</div>
        ) : list.data.data.length === 0 ? (
          <p className="text-xs text-[var(--c-text-2)] p-4">لا توجد محادثات بعد. تظهر هنا رسائل العملاء فور وصولها من القنوات المربوطة.</p>
        ) : (
          <>
            <ul className="divide-y divide-[var(--c-line)]">
              {list.data.data.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => choose(c)}
                    aria-current={c.id === openId ? 'true' : undefined}
                    className={cn(
                      'motion-micro w-full text-right px-4 py-3 flex items-start gap-2.5 cursor-pointer',
                      c.id === openId ? 'bg-[var(--c-brand-soft)]' : 'hover:bg-[var(--c-surface-2)]',
                    )}
                  >
                    <ChannelIcon kind={c.kind} className="mt-0.5" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[var(--c-text)] truncate">{contactLabel(c)}</span>
                        <span className="text-[11px] text-[var(--c-muted)] shrink-0">
                          <DateLines text={timeFmt.format(new Date(c.lastAt))} />
                        </span>
                      </span>
                      <span className="flex items-center justify-between gap-2 mt-0.5">
                        <span className="text-xs text-[var(--c-text-2)] truncate">{c.lastText || 'رسالة غير نصية'}</span>
                        {c.unread > 0 && (
                          <span className="text-[10px] min-w-[17px] h-[17px] px-1 rounded-badge bg-[var(--c-brand)] text-[var(--c-on-brand)] flex items-center justify-center font-bold">
                            {c.unread}
                          </span>
                        )}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {list.data.total > list.data.pageSize && (
              <TablePagination
                page={page}
                totalPages={Math.ceil(list.data.total / list.data.pageSize)}
                onPage={setPage}
                shown={list.data.data.length}
                total={list.data.total}
                noun="محادثة"
              />
            )}
          </>
        )}
      </Card>

      {open ? (
        <Thread key={open.id} conversation={open} />
      ) : (
        <Card icon={MessagesSquare} title="المحادثة" description="اختر محادثة من القائمة لعرض رسائلها والرد عليها.">
          <p className="text-xs text-[var(--c-text-2)]">لم يتم اختيار محادثة.</p>
        </Card>
      )}
    </div>
  );
};

const Thread: React.FC<{ conversation: Conversation }> = ({ conversation: c }) => {
  // Only this chat's own events read the thread again; the server announces every change.
  const tick = useInboxTick(c.id);
  const thread = useLastSeen(`thread:${c.id}`, () => fetchThread(c.id), tick);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  // A new order starts with this chat's customer; the merchant picks the products and saves.
  const newOrder = () => {
    const fromChat: OrderFromChat = { phone: c.phone ?? '', name: c.contactName ?? '', source: c.kind === 'whatsapp' ? 'whatsapp' : 'direct' };
    navigate('/orders/new', { state: { fromChat } });
  };

  // Opening a chat clears its unread count; the list follows through the live event.
  useEffect(() => {
    if (c.unread > 0) void markRead(c.id);
  }, [c.id, c.unread]);
  // The newest message stays in view inside the chat box only, never moving the page, and
  // never yanking the merchant away from older messages being read.
  const firstLoad = useRef(true);
  useEffect(() => {
    const el = box.current;
    if (!el || !thread.data) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    if (firstLoad.current || nearBottom) el.scrollTo({ top: el.scrollHeight });
    firstLoad.current = false;
  }, [thread.data]);

  const send = async () => {
    if (sending) return;
    const body = text.trim();
    if (!body) return setError('اكتب الرسالة.');
    setSending(true);
    try {
      await sendReply(c.id, body);
      setText('');
    } catch (e) {
      notify.error('تعذّر إرسال الرسالة', { description: errorMessage(e) });
    } finally {
      setSending(false);
    }
  };

  return (
    <Card
      iconNode={
        <span className="w-8 h-8 shrink-0 rounded-icon bg-[var(--c-surface)] border border-[var(--c-line)] flex items-center justify-center">
          <ChannelIcon kind={c.kind} />
        </span>
      }
      title={contactLabel(c)}
      description={`${CHANNEL_LABEL[c.kind]} - ${c.channelName}${c.phone ? ` - ${c.phone}` : ''}`}
    >
      <div ref={box} className="h-[28rem] overflow-y-auto rounded-control border border-[var(--c-line)] bg-[var(--c-surface-2)] p-3 space-y-2">
        {!thread.data ? (
          <div className="flex justify-center py-6">{thread.error ? <p className="text-xs text-rose-700">{thread.error}</p> : <DotsSpinner />}</div>
        ) : (
          thread.data.map((m) => (
            <div key={m.id} className={cn('flex', m.direction === 'out' ? 'justify-start' : 'justify-end')}>
              <div
                className={cn(
                  'max-w-[75%] rounded-control px-3 py-2 text-sm whitespace-pre-wrap break-words shadow-xs',
                  m.direction === 'out' ? 'bg-[var(--c-brand-soft)] text-[var(--c-text)]' : 'bg-[var(--c-surface)] border border-[var(--c-line)] text-[var(--c-text)]',
                )}
              >
                {m.text || <span className="text-[var(--c-muted)]">رسالة غير نصية</span>}
                <span className="flex items-center gap-1 mt-1 text-[10px] text-[var(--c-muted)]">
                  <DateLines text={timeFmt.format(new Date(m.createdAt))} />
                  {m.direction === 'out' && STATUS_TEXT[m.status] && <span className={cn(m.status === 'failed' && 'text-rose-700')}>- {STATUS_TEXT[m.status]}</span>}
                </span>
                {m.status === 'failed' && m.error && <span className="block text-[11px] text-rose-700 mt-0.5">{m.error}</span>}
              </div>
            </div>
          ))
        )}
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={newOrder}
          className="motion-micro motion-press inline-flex items-center gap-1.5 h-9 px-3 rounded-control text-xs border border-[var(--c-brand)] text-[var(--c-brand)] bg-[var(--c-surface)] hover:bg-[var(--c-brand-soft)] cursor-pointer"
        >
          <ShoppingBag className="w-3.5 h-3.5" />
          إنشاء طلب
        </button>
      </div>

      {c.canReply ? (
        <div className="space-y-2">
          {c.humanAgent && <StatusNote tone="info" icon={Clock} text="مرّ أكثر من 24 ساعة على آخر رسالة من العميل. يصل الرد الذي يكتبه أحد أفراد الفريق خلال 7 أيام من رسالته." />}
          <textarea
            value={text}
            onChange={(e) => (setText(e.target.value), setError(''))}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            rows={3}
            maxLength={MAX_REPLY}
            placeholder="اكتب الرد..."
            aria-label="نص الرد"
            className={textareaCls}
          />
          {error && <p className="text-xs text-rose-700">{error}</p>}
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void send()}
              disabled={sending}
              className="motion-micro motion-press inline-flex items-center gap-1.5 h-9 px-3 rounded-control text-xs bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] cursor-pointer disabled:opacity-50"
            >
              {sending ? <DotsSpinner /> : <SendHorizontal className="w-3.5 h-3.5" />}
              إرسال
            </button>
          </div>
        </div>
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
    </Card>
  );
};
