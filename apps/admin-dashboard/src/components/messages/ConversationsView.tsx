import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MessagesSquare } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { TablePagination } from '@/components/common/table-pagination';
import { ChannelIcon, contactLabel } from '@/components/messages/ChannelIcon';
import { ChatWindow } from '@/components/messages/ChatWindow';
import { fetchConversation, fetchConversations, type Conversation } from '@/lib/api/inbox-api';
import { useLastSeen } from '@/lib/last-seen';
import { cairoFormat } from '@/lib/order-dates';
import { DateLines } from '@/components/common/DateLines';

const timeFmt = cairoFormat({ timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', hour: 'numeric', minute: '2-digit' });

/** The «المحادثات» tab: every chat of every channel, newest first; a press opens the chat in its own window. */
export const ConversationsView: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const openId = params.get('c') ?? '';
  const [page, setPage] = useState(1);
  const list = useLastSeen(`inbox:${page}`, () => fetchConversations(page), { areas: ['conversations'] });
  // The open chat stays open when new chats push it off the page shown.
  const [kept, setKept] = useState<Conversation>();
  const found = list.data?.data.find((c) => c.id === openId);
  if (found && found !== kept) setKept(found);
  const open = found ?? (kept?.id === openId ? kept : undefined);

  // A link (a notification) may name a chat that is not on the page shown.
  const missing = !!list.data && !!openId && !open;
  useEffect(() => {
    if (missing) fetchConversation(openId).then(setKept, () => undefined);
  }, [missing, openId]);

  const choose = (c: Conversation) => {
    setKept(c);
    setParams({ c: c.id }, { replace: true, state: { tab: true } });
  };

  return (
    <>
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
                    aria-haspopup="dialog"
                    className="motion-micro w-full text-right px-4 py-3 flex items-start gap-2.5 cursor-pointer hover:bg-[var(--c-surface-2)]"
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

      <ChatWindow conversation={open} onClose={() => setParams({}, { replace: true, state: { tab: true } })} />
    </>
  );
};
