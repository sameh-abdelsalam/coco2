import React, { useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { CheckCheck, Filter, X } from 'lucide-react';
import { cn } from 'cn';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { floatingBarCls } from '@/components/ui/floating-bar';
import { BottomBar } from '@/components/layout/BottomBars';
import { notify } from '@/lib/notify';

/* ------------------------------------------------------------------ */
/* Floating action bar                                                 */
/* ------------------------------------------------------------------ */

export interface TableAction {
  id: string;
  label: string;
  icon: LucideIcon;
  variant?: 'primary' | 'default' | 'destructive';
  onRun: () => void | Promise<void>;
  /** Hide the action entirely (for example when the user lacks permission). */
  hidden?: boolean;
}

interface FloatingActionBarProps {
  selectedCount: number;
  onClearSelection: () => void;
  /** Chooses every row of the page; shown on a phone, where the table's own box is not. */
  onSelectPage?: () => void;
  /** Actions on the selected rows. Rendered only while rows are selected. */
  selectionActions: TableAction[];
  activeFilterCount: number;
  onClearFilters: () => void;
  /** Actions on the filtered result (for example "export filtered"). */
  filterActions: TableAction[];
  /** Number of rows in the filtered result, shown next to the filter count. */
  filteredCount?: number;
}

const ActionButton: React.FC<{ action: TableAction; busy: boolean; disabled?: boolean; onRun: (a: TableAction) => void }> = ({ action, busy, disabled, onRun }) => {
  const Icon = action.icon;
  return (
    <button
      type="button"
      disabled={disabled}
      title={action.label}
      aria-label={action.label}
      onClick={() => onRun(action)}
      className={cn(
        'h-8 max-md:h-9 px-2.5 shrink-0 rounded-control text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
        action.variant === 'primary' && 'bar-primary bg-[var(--c-brand)] hover:bg-[var(--c-brand-hover)] text-[var(--c-on-brand)]',
        action.variant === 'destructive' && 'text-rose-600 hover:bg-rose-50',
        (!action.variant || action.variant === 'default') && 'text-[var(--c-text)] hover:bg-[var(--c-brand-soft)]',
      )}
    >
      {busy ? <DotsSpinner className="size-3.5" /> : <Icon className="w-3.5 h-3.5" />}
      <span className={action.variant === 'primary' ? undefined : 'md:hidden xl:inline'}>{action.label}</span>
    </button>
  );
};

/**
 * Place it as the last child of the page, after the table card. It reserves a
 * constant-height strip (no layout shift) at the end of the page, while the bar
 * itself is drawn by `BottomBar` at the very bottom of the screen, centered in the content area next to the
 * sidebar and never sits on top of the pagination at the end of the page.
 */
export const FloatingActionBar: React.FC<FloatingActionBarProps> = ({
  selectedCount,
  onClearSelection,
  onSelectPage,
  selectionActions,
  activeFilterCount,
  onClearFilters,
  filterActions,
  filteredCount,
}) => {
  const hasSelection = selectedCount > 0;
  const hasFilters = activeFilterCount > 0;
  const visible = hasSelection || hasFilters;
  const selActions = selectionActions.filter((a) => !a.hidden);
  const fActions = filterActions.filter((a) => !a.hidden);
  // One action at a time for the whole bar: a bulk delete and an export (or the same action
  // twice) must never run together on the same selection.
  const [busyId, setBusyId] = useState<string | null>(null);
  const busyRef = useRef(false);
  const run = async (action: TableAction) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusyId(action.id);
    try {
      await action.onRun();
    } catch (e) {
      notify.error('تعذّر تنفيذ الإجراء', { description: e instanceof Error ? e.message : undefined });
    } finally {
      busyRef.current = false;
      setBusyId(null);
    }
  };

  return (
    <BottomBar spacer="h-12 mt-3">
      <div
        aria-live="polite"
        role="toolbar"
        aria-label="إجراءات الجدول"
        aria-hidden={!visible}
        // Hidden, its buttons must not take keyboard focus either (aria-hidden alone leaves them in the tab order).
        inert={!visible}
        className={cn(
          // Full page width (owner, 2026-12-04): solid green bar, white buttons with dark text at the start (right), one close button at the end (left).
          floatingBarCls,
          'motion-appear w-full overflow-x-auto flex items-center justify-start gap-2 h-12 px-4',
          '[&_button]:!rounded-bar [&_.bar-chip]:!rounded-bar [&_button]:!bg-[var(--c-surface)] [&_button]:!text-[var(--c-text)] [&_button_svg]:!text-[var(--c-text)] [&_button:hover]:!bg-[var(--c-brand-soft)] [&_.bar-chip]:!bg-[var(--c-surface)] [&_.bar-chip]:!text-[var(--c-text)] [&_.bar-chip_*]:!text-[var(--c-text)] [&_.bar-sep]:!bg-[var(--c-surface)]/40',
          visible ? 'opacity-100 translate-y-0 pointer-events-auto' : 'opacity-0 translate-y-2 pointer-events-none',
        )}
      >
        {hasSelection && (
          <div className="bar-group flex items-center gap-1">
            <span className="bar-chip px-2 h-7 rounded-badge bg-[var(--c-brand-soft)] text-[var(--c-brand)] text-xs font-bold flex items-center whitespace-nowrap">
              {selectedCount} محدد
            </span>
            {onSelectPage && (
              <button
                type="button"
                onClick={onSelectPage}
                className="md:hidden h-9 px-2.5 shrink-0 rounded-control text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                تحديد الكل
              </button>
            )}
            {selActions.map((a) => (
              <ActionButton key={a.id} action={a} busy={busyId === a.id} disabled={!hasSelection || busyId !== null} onRun={(x) => void run(x)} />
            ))}
          </div>
        )}

        {hasSelection && hasFilters && <div className="bar-sep w-px h-6 bg-[var(--c-line)] mx-1 shrink-0" />}

        {hasFilters && (
          <div className="bar-group flex items-center gap-1">
            <span className="bar-chip px-2 h-7 rounded-badge bg-[var(--c-brand-soft)] text-[var(--c-text)] text-xs font-bold flex items-center gap-1 whitespace-nowrap">
              <Filter className="w-3 h-3 text-[var(--c-brand)]" />
              {activeFilterCount} فلتر
              {filteredCount !== undefined && <span className="hidden sm:inline font-normal text-[var(--c-text-2)]">({filteredCount} نتيجة)</span>}
            </span>
            {fActions.map((a) => (
              <ActionButton key={a.id} action={a} busy={busyId === a.id} disabled={busyId !== null} onRun={(x) => void run(x)} />
            ))}
          </div>
        )}

        {/* Closing the bar clears both the selection and the filters, so nothing keeps it open. */}
        <button
          type="button"
          disabled={busyId !== null}
          onClick={() => {
            if (hasSelection) onClearSelection();
            if (hasFilters) onClearFilters();
          }}
          title="إغلاق الشريط"
          aria-label="إغلاق الشريط"
          className="mr-auto sticky left-0 h-8 w-8 max-md:h-9 max-md:w-9 shrink-0 rounded-control flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </BottomBar>
  );
};
