import { startTransition } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bell, type LucideIcon } from 'lucide-react';
import { cn } from 'cn';
import { NoticesList } from './NoticesList';
import { useActiveInSight } from '@/hooks/use-active-in-sight';
import { useRegisterOwnTabs } from './page-notices';
import { noticePage, useNotices } from '@/lib/notices';

export interface PageTab {
  id: string;
  label: string;
  icon: LucideIcon;
  /** The tab's own address, so a tab opens from a link and the back button moves between tabs. */
  to: string;
}

/** The address flag that opens the page's «الإشعارات» tab. */
const NOTICES = 'notices';

/**
 * The parts of one page as browser tabs (owner, 2026-12-09: messages, store design, abandoned carts):
 * the open tab is white and joins the line under the row, the others sit behind it in brand green with white text (owner, 2026-12-09).
 * The last tab is always «الإشعارات» (owner, 2026-12-10): only this page's notifications, their unread
 * count beside the name. While it is open the page's own content (the siblings after the row) is hidden.
 * `shell` marks the row the app shell adds to a page that has no tabs of its own.
 */
export function PageTabs({ tabs, active, label, shell = false }: { tabs: readonly PageTab[]; active: string; label: string; shell?: boolean }) {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  useRegisterOwnTabs(shell);
  const page = noticePage(pathname);
  const notices = useNotices(page);
  const open = new URLSearchParams(search).has(NOTICES);
  const row = useActiveInSight<HTMLElement>(open ? NOTICES : active);
  // Home holds every notification, so its count is all the unread ones.
  const count = page === 'home' ? notices.unread : (notices.byPage[page] ?? 0);
  const go = (to: string) => startTransition(() => void navigate(to, { state: { tab: true } }));
  const noticesTo = () => {
    const q = new URLSearchParams(search);
    q.set(NOTICES, '1');
    return `${pathname}?${q}`;
  };
  const all = [...tabs.map((t) => ({ ...t, sel: !open && t.id === active, to: t.to })), { id: NOTICES, label: 'الإشعارات', icon: Bell, to: noticesTo(), sel: open }];
  return (
    <>
      <nav ref={row} aria-label={label} data-notices-open={open || undefined} className="flex items-end gap-1 border-b border-[var(--c-line-strong)] overflow-x-auto px-1">
        {all.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              // A tab keeps the page where it is (no jump to the top) and swaps as a transition, without a blank frame.
              onClick={() => !t.sel && go(t.to)}
              aria-current={t.sel ? 'page' : undefined}
              className={cn(
                'motion-micro shrink-0 -mb-px inline-flex items-center gap-1.5 px-4 h-10 rounded-t-control border text-sm font-medium cursor-pointer whitespace-nowrap',
                t.sel
                  ? 'bg-[var(--c-surface)] text-[var(--c-brand)] border-[var(--c-line-strong)] border-b-[var(--c-surface)]'
                  : 'bg-[var(--c-brand)] text-[var(--c-on-brand)] border-[var(--c-brand)] border-b-[var(--c-line-strong)] hover:bg-[var(--c-brand-hover)]',
              )}
            >
              <Icon className={cn('w-4 h-4', t.sel ? 'text-[var(--c-brand)]' : 'text-[var(--c-on-brand)]')} />
              {t.label}
              {t.id === NOTICES && count > 0 && (
                <span className="min-w-5 h-5 px-1.5 rounded-badge bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">{count > 99 ? '99+' : count}</span>
              )}
            </button>
          );
        })}
      </nav>
      {open && (
        <div className="notices-panel">
          <NoticesList
            list={notices.data}
            unread={count}
            page={page}
            onChanged={() => void notices.reload()}
            failed={notices.failed}
            loading={notices.loading}
            onRetry={() => void notices.reload()}
            onMore={notices.more ? notices.loadMore : undefined}
            empty="لا توجد إشعارات لهذه الصفحة. تظهر هنا أحداثها ومشكلاتها فور حدوثها."
          />
        </div>
      )}
    </>
  );
}
