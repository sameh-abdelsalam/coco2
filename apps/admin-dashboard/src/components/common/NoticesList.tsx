import { useRef, useState } from 'react';
import { Bell, Check, CheckCheck } from 'lucide-react';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { cn } from 'cn';
import { errorMessage } from '@/lib/api/client';
import { notify, openPage } from '@/lib/notify';
import { markNoticesRead, NOTICE_KINDS, type Notice } from '@/lib/notices';
import { cairoFormat } from '@/lib/order-dates';

const timeFmt = cairoFormat({ day: '2-digit', month: '2-digit', hour: 'numeric', minute: '2-digit' });
const yearFmt = cairoFormat({ day: '2-digit', month: '2-digit', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const yearOf = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric' });
/** The notice's time, with its year when not this year; a missing or broken date shows nothing. */
const noticeTime = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return yearOf.format(d) === yearOf.format(new Date()) ? timeFmt.format(d) : yearFmt.format(d);
};

/**
 * The list of one tab of the notifications page. Opening a notification marks it read and opens what
 * it is about; the check beside it marks it read only, and «تعليم الكل كمقروء» clears the whole tab.
 */
export function NoticesList({
  list,
  unread,
  group,
  onChanged,
  empty,
  failed,
  loading,
  onRetry,
  onMore,
}: {
  list: Notice[];
  unread: number;
  group: string;
  onChanged: (ids: number[]) => void;
  empty: string;
  failed?: boolean;
  loading?: boolean;
  onRetry?: () => void;
  /** Reads the next older notifications; absent when there are none. */
  onMore?: () => Promise<void>;
}) {
  const [marking, setMarking] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const markingRef = useRef(false);
  const openingRef = useRef<number | null>(null);
  const markRead = async (ids: number[]) => {
    if (markingRef.current) return;
    markingRef.current = true;
    setMarking(true);
    try {
      await markNoticesRead(ids, group);
      onChanged(ids);
    } catch (e) {
      notify.error('تعذّر تحديث الإشعارات', { description: errorMessage(e) });
    } finally {
      markingRef.current = false;
      setMarking(false);
    }
  };
  return (
    <div>
      <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-2.5 border-b border-[var(--c-line)]">
        <span className="text-sm text-[var(--c-text)]">{unread ? `${unread} غير مقروءة` : loading ? '' : 'كل الإشعارات مقروءة'}</span>
        {unread > 0 && (
          <button
            type="button"
            disabled={marking}
            onClick={() => void markRead([])}
            className="motion-micro inline-flex items-center gap-1 text-xs text-[var(--c-brand)] cursor-pointer disabled:opacity-50"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            تعليم الكل كمقروء
          </button>
        )}
      </div>
      {list.length === 0 ? (
        failed ? (
          <div className="px-3 py-10 text-center text-xs text-[var(--c-text-2)] space-y-2" role="alert">
            <p>تعذّر تحميل الإشعارات الآن.</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="motion-micro motion-press px-3 py-1.5 rounded-control text-xs font-bold bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-[var(--c-text)] hover:bg-[var(--c-brand-soft)] cursor-pointer"
              >
                إعادة المحاولة
              </button>
            )}
          </div>
        ) : loading ? (
          <p className="px-3 py-10 flex items-center justify-center gap-2 text-xs text-[var(--c-text-2)]" role="status">
            <DotsSpinner className="text-[var(--c-brand)]" /> جارٍ تحميل الإشعارات
          </p>
        ) : (
          <p className="px-3 py-10 text-center text-xs text-[var(--c-muted)]">{empty}</p>
        )
      ) : (
        <ul className="divide-y divide-[var(--c-line)]">
          {list.map((n) => {
            const Icon = NOTICE_KINDS[n.kind]?.icon ?? Bell;
            return (
              <li key={n.id} className={cn('flex items-center', !n.readAt && 'bg-[var(--c-surface-2)]')}>
                <button
                  type="button"
                  onClick={() => {
                    if (openingRef.current === n.id) return;
                    openingRef.current = n.id;
                    // The same notice can be opened again once this press settles; the guard only stops a double press.
                    window.setTimeout(() => (openingRef.current = null), 600);
                    if (!n.readAt) void markRead([n.id]);
                    if (n.link) openPage(n.link);
                  }}
                  className="motion-micro min-w-0 flex-1 text-right flex items-start gap-3 px-4 sm:px-5 py-3 cursor-pointer hover:bg-[var(--c-brand-soft)]"
                >
                  <span
                    className={cn('shrink-0 w-8 h-8 rounded-icon flex items-center justify-center', NOTICE_KINDS[n.kind]?.tone ?? 'text-[var(--c-text)] bg-[var(--c-brand-soft)]')}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-[var(--c-text)]">{n.title}</span>
                    {n.body && <span className="block text-xs text-[var(--c-text-2)] leading-relaxed">{n.body}</span>}
                    <span className="block text-[11px] text-[var(--c-muted)] mt-0.5">{noticeTime(n.createdAt)}</span>
                  </span>
                  {!n.readAt && <span className="sr-only">غير مقروء</span>}
                </button>
                {!n.readAt && (
                  <button
                    type="button"
                    disabled={marking}
                    onClick={() => void markRead([n.id])}
                    aria-label={`تعليم كمقروء: ${n.title}`}
                    title="تعليم كمقروء"
                    className="motion-micro motion-press shrink-0 w-9 h-9 ml-3 sm:ml-4 rounded-icon border border-[var(--c-line)] bg-[var(--c-surface)] text-[var(--c-brand)] hover:bg-[var(--c-brand-soft)] flex items-center justify-center cursor-pointer disabled:opacity-50"
                  >
                    <Check className="w-4 h-4" aria-hidden />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {onMore && list.length > 0 && (
        <div className="flex justify-center border-t border-[var(--c-line)] p-2.5">
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => {
              setLoadingMore(true);
              void onMore()
                .catch((e) => notify.error('تعذّر تحميل المزيد من الإشعارات', { description: errorMessage(e) }))
                .finally(() => setLoadingMore(false));
            }}
            className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control border border-[var(--c-line-strong)] bg-[var(--c-surface)] text-xs text-[var(--c-text)] hover:bg-[var(--c-brand-soft)] cursor-pointer disabled:opacity-50"
          >
            {loadingMore ? <DotsSpinner className="text-[var(--c-brand)]" /> : null}
            عرض المزيد
          </button>
        </div>
      )}
    </div>
  );
}
