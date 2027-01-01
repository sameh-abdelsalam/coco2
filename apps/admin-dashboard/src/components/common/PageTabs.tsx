import { startTransition } from 'react';
import { useNavigate } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import { cn } from 'cn';
import { useSectionTitle } from '@/hooks/use-section-title';
import { useActiveInSight } from '@/hooks/use-active-in-sight';

export interface PageTab {
  id: string;
  label: string;
  icon: LucideIcon;
  /** The tab's own address, so a tab opens from a link and the back button moves between tabs. */
  to: string;
  /** What waits in it, in red beside the name. */
  count?: number;
  /** One line under the header's title while the tab is open; the page's own line without it. */
  about?: string;
}

/**
 * The parts of one page as browser tabs (owner, 2026-12-09: messages, store design, abandoned carts):
 * the open tab is white and joins the line under the row, the others sit behind it in brand green with white text (owner, 2026-12-09).
 */
export function PageTabs({ tabs, active, label }: { tabs: readonly PageTab[]; active: string; label: string }) {
  const navigate = useNavigate();
  const row = useActiveInSight<HTMLElement>(active);
  const open = tabs.find((t) => t.id === active);
  useSectionTitle(open?.label, open?.about);
  const go = (to: string) => startTransition(() => void navigate(to, { state: { tab: true } }));
  return (
    <nav ref={row} aria-label={label} className="flex items-end gap-1 border-b border-[var(--c-line-strong)] overflow-x-auto px-1">
      {tabs.map((t) => {
        const Icon = t.icon;
        const sel = t.id === active;
        const count = t.count ?? 0;
        return (
          <button
            key={t.id}
            type="button"
            // A tab keeps the page where it is (no jump to the top) and swaps as a transition, without a blank frame.
            onClick={() => !sel && go(t.to)}
            aria-current={sel ? 'page' : undefined}
            className={cn(
              'motion-micro shrink-0 -mb-px inline-flex items-center gap-1.5 px-4 h-10 rounded-t-control border text-sm font-medium cursor-pointer whitespace-nowrap',
              sel
                ? 'bg-[var(--c-surface)] text-[var(--c-brand)] border-[var(--c-line-strong)] border-b-[var(--c-surface)]'
                : 'bg-[var(--c-brand)] text-[var(--c-on-brand)] border-[var(--c-brand)] border-b-[var(--c-line-strong)] hover:bg-[var(--c-brand-hover)]',
            )}
          >
            <Icon className={cn('w-4 h-4', sel ? 'text-[var(--c-brand)]' : 'text-[var(--c-on-brand)]')} />
            {t.label}
            {count > 0 && (
              <span className="min-w-5 h-5 px-1.5 rounded-badge bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">{count > 99 ? '99+' : count}</span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
