import { Bell, CheckCheck } from 'lucide-react';
import { cn } from 'cn';
import { errorMessage } from '@/lib/api/client';
import { notify, openPage } from '@/lib/notify';
import { markNoticesRead, NOTICE_KINDS, type Notice } from '@/lib/notices';

const timeFmt = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
/** The notice's time; a missing or broken date shows nothing instead of breaking the list. */
const noticeTime = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : timeFmt.format(d);
};

/**
 * One list of notifications, for the bell's window (every page) and a page's «الإشعارات» tab (that
 * page only). Opening one marks it read and opens its record; «تعليم الكل كمقروء» clears the list's count.
 */
export function NoticesList({
  list,
  unread,
  page,
  onChanged,
  onOpen,
  empty,
}: {
  list: Notice[];
  unread: number;
  page: string;
  onChanged: () => void;
  onOpen?: () => void;
  empty: string;
}) {
  const markRead = (ids: number[]) =>
    markNoticesRead(ids, page)
      .then(onChanged)
      .catch((e) => notify.error('تعذّر تحديث الإشعارات', { description: errorMessage(e) }));
  return (
    <div className="rounded-container border border-[#C8C8C8] bg-white overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-[#C8C8C8] bg-[#EAF7F0]">
        <span className="text-sm text-[#333333]">{unread ? `${unread} غير مقروءة` : 'كل الإشعارات مقروءة'}</span>
        {unread > 0 && (
          <button type="button" onClick={() => void markRead([])} className="motion-micro inline-flex items-center gap-1 text-xs text-[#0B5E3B] cursor-pointer">
            <CheckCheck className="w-3.5 h-3.5" />
            تعليم الكل كمقروء
          </button>
        )}
      </div>
      {list.length === 0 ? (
        <p className="px-3 py-10 text-center text-xs text-[#737373]">{empty}</p>
      ) : (
        <ul className="divide-y divide-[#C8C8C8]">
          {list.map((n) => {
            const Icon = NOTICE_KINDS[n.kind]?.icon ?? Bell;
            return (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => {
                    if (!n.readAt) void markRead([n.id]);
                    onOpen?.();
                    if (n.link) openPage(n.link);
                  }}
                  className={cn('motion-micro w-full text-right flex items-start gap-2.5 px-3 py-2.5 cursor-pointer', !n.readAt && 'bg-[#F4FBF7]')}
                >
                  <span className={cn('shrink-0 w-8 h-8 rounded-icon flex items-center justify-center', NOTICE_KINDS[n.kind]?.tone ?? 'text-[#333333] bg-[#EAF7F0]')}>
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-[#333333]">{n.title}</span>
                    {n.body && <span className="block text-xs text-[#555555] leading-relaxed">{n.body}</span>}
                    <span className="block text-[11px] text-[#737373] mt-0.5">{noticeTime(n.createdAt)}</span>
                  </span>
                  {!n.readAt && <span className="shrink-0 mt-1.5 w-2 h-2 rounded-full bg-[#0F9D58]" aria-label="غير مقروء" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
