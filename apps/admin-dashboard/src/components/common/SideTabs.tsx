import React, { startTransition, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, type LucideIcon } from 'lucide-react';
import { cn } from 'cn';
import { useSectionTitle } from '@/hooks/use-section-title';
import { STEP_MOVE } from '@/hooks/use-page-key';

export interface SideTab {
  id: string;
  label: string;
  /** Its group's name, shown above the group's first tab. */
  group?: string;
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
 * A page with an inner side navigation (the settings): the tab is in the address (/<base>/<tab>), so a
 * tab opens from a link and the back button moves between tabs. Tabs come in groups, each under its
 * name. From 900px (a phone asking for the desktop site is 980px wide) the list sits beside the open tab;
 * below it the list is a page of its own (`chosen` false) and an open tab shows alone, with
 * a button back to the list.
 */
export function SideTabs({
  base,
  tabs,
  active,
  chosen,
  label,
  children,
}: {
  base: string;
  tabs: SideTab[];
  active: string;
  /** The address names a tab; without one a wide screen opens the first and a narrow one shows the list. */
  chosen: boolean;
  label: string;
  children: React.ReactNode;
}) {
  const navigate = useNavigate();
  const open = tabs.find((t) => t.id === active);
  useSectionTitle(chosen ? open?.label : undefined, open?.about);
  const go = (to: string) => startTransition(() => void navigate(to, STEP_MOVE));
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[13rem_1fr] xl:grid-cols-[16rem_1fr] gap-3 items-start pb-8">
      <nav
        aria-label={label}
        className={cn(
          'lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] overflow-y-auto bg-[var(--c-surface)] rounded-surface border border-[var(--c-line)] shadow-xs p-2 flex-col gap-1 lg:flex',
          chosen ? 'hidden' : 'flex',
        )}
      >
        {tabs.map((t, i) => {
          const Icon = t.icon;
          const sel = chosen && t.id === active;
          return (
            <React.Fragment key={t.id}>
              {t.group && t.group !== tabs[i - 1]?.group && <h2 className="px-3 pt-3 pb-1 text-sm font-bold text-[var(--c-brand)]">{t.group}</h2>}
              <button
                type="button"
                onClick={() => !sel && go(`/${base}/${t.id}`)}
                aria-current={sel ? 'page' : undefined}
                className={cn(
                  'motion-micro shrink-0 flex items-center gap-2.5 px-3 py-2.5 lg:py-2 rounded-control text-right cursor-pointer',
                  sel ? 'bg-[var(--c-brand-soft)] text-[var(--c-brand)] lg:shadow-[inset_-3px_0_0_var(--c-brand)]' : 'text-[var(--c-text)] hover:bg-[var(--c-brand-soft)]',
                  !chosen && t.id === active && 'lg:bg-[var(--c-brand-soft)] lg:text-[var(--c-brand)]',
                )}
              >
                <Icon className={cn('w-4 h-4 shrink-0', sel ? 'text-[var(--c-brand)]' : 'text-[var(--c-text-2)]')} />
                <span className="min-w-0 text-sm font-bold">{t.label}</span>
              </button>
            </React.Fragment>
          );
        })}
      </nav>
      <div className={cn('space-y-3 min-w-0', !chosen && 'max-lg:hidden')}>
        <button
          type="button"
          onClick={() => go(`/${base}`)}
          className="lg:hidden motion-micro motion-press inline-flex items-center gap-1.5 h-9 px-3 rounded-control border border-[var(--c-line-strong)] bg-[var(--c-surface)] text-xs font-bold text-[var(--c-text)] hover:bg-[var(--c-brand-soft)] cursor-pointer"
        >
          <ArrowRight className="w-4 h-4" />
          {label}
        </button>
        <Step key={active}>{children}</Step>
      </div>
    </div>
  );
}
