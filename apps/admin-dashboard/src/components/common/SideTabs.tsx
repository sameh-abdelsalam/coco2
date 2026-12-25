import React from 'react';
import { useNavigate } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import { cn } from 'cn';
import { useActiveInSight } from '@/hooks/use-active-in-sight';

export interface SideTab {
  id: string;
  label: string;
  hint: React.ReactNode;
  icon: LucideIcon;
}

/**
 * A page with an inner side navigation (settings, store design, abandoned carts): the tab is in the
 * address (/<base>/<tab>), so a tab opens from a link and the back button moves between tabs.
 */
export function SideTabs({
  base,
  tabs,
  active,
  label,
  mayLeave,
  children,
}: {
  base: string;
  tabs: SideTab[];
  active: string;
  label: string;
  /** Asked before another tab opens; false stays (the guided setup, with an edit not saved). */
  mayLeave?: () => boolean;
  children: React.ReactNode;
}) {
  const navigate = useNavigate();
  const row = useActiveInSight<HTMLElement>(active);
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
              onClick={() => (sel || !mayLeave || mayLeave()) && navigate(`/${base}/${t.id}`)}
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
      <div key={active} className="space-y-3 min-w-0">
        {children}
      </div>
    </div>
  );
}
