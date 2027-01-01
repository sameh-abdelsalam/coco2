import React, { startTransition, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import { cn } from 'cn';
import { useSectionTitle } from '@/hooks/use-section-title';
import { useActiveInSight } from '@/hooks/use-active-in-sight';
import { STEP_MOVE } from '@/hooks/use-page-key';

export interface SideTab {
  id: string;
  label: string;
  hint: React.ReactNode;
  /** One line under the header's title while the tab is open; the page's own line without it. */
  about?: string;
  icon: LucideIcon;
}

/**
 * One step's content. Its cards rise together (`motion-enter`); the blocks inside them do not fade
 * one by one while it enters (`data-entering`, index.css), or the whole step looks redrawn.
 */
function Step({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = window.setTimeout(() => ref.current?.removeAttribute('data-entering'), 250);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <div ref={ref} data-entering="" className="space-y-3 min-w-0">
      {children}
    </div>
  );
}

/**
 * A page with an inner side navigation (settings, store design, abandoned carts): the tab is in the
 * address (/<base>/<tab>), so a tab opens from a link and the back button moves between tabs. The
 * tabs and `head` stay in place on a move; only the open tab's content swaps.
 */
export function SideTabs({
  base,
  tabs,
  active,
  label,
  mayLeave,
  head,
  children,
}: {
  base: string;
  tabs: SideTab[];
  active: string;
  label: string;
  /** Asked before another tab opens; false stays (the guided setup, with an edit not saved). */
  mayLeave?: () => boolean;
  /** Shown above every tab's content, and never redrawn by a move. */
  head?: React.ReactNode;
  children: React.ReactNode;
}) {
  const navigate = useNavigate();
  const row = useActiveInSight<HTMLElement>(active);
  const open = tabs.find((t) => t.id === active);
  useSectionTitle(open?.label, open?.about);
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[16rem_1fr] gap-3 items-start pb-8">
      <nav
        ref={row}
        aria-label={label}
        className="lg:sticky lg:top-20 bg-[var(--c-surface)] rounded-surface border border-[var(--c-line)] shadow-xs p-2 flex lg:flex-col gap-1 overflow-x-auto"
      >
        {tabs.map((t) => {
          const Icon = t.icon;
          const sel = t.id === active;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => !sel && (!mayLeave || mayLeave()) && startTransition(() => void navigate(`/${base}/${t.id}`, STEP_MOVE))}
              aria-current={sel ? 'page' : undefined}
              className={cn(
                'motion-micro shrink-0 flex items-center gap-2.5 px-3 py-2.5 rounded-control text-right cursor-pointer',
                sel ? 'bg-[var(--c-brand-soft)] text-[var(--c-brand)] lg:shadow-[inset_-3px_0_0_var(--c-brand)]' : 'text-[var(--c-text)] hover:bg-[var(--c-brand-soft)]',
              )}
            >
              <Icon className={cn('w-4 h-4 shrink-0', sel ? 'text-[var(--c-brand)]' : 'text-[var(--c-text-2)]')} />
              <span className="min-w-0">
                <span className="block text-sm font-bold whitespace-nowrap">{t.label}</span>
                <span className="hidden lg:block text-[11px] text-[var(--c-muted)] mt-0.5">{t.hint}</span>
              </span>
            </button>
          );
        })}
      </nav>
      <div className="space-y-3 min-w-0">
        {head}
        <Step key={active}>{children}</Step>
      </div>
    </div>
  );
}
