import React, { useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Filter, X } from 'lucide-react';
import { cn } from 'cn';
import { DotsSpinner } from '@/components/ui/dots-spinner';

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
  /** Actions on the selected rows. Rendered only while rows are selected. */
  selectionActions: TableAction[];
  activeFilterCount: number;
  onClearFilters: () => void;
  /** Actions on the filtered result (for example "export filtered"). */
  filterActions: TableAction[];
  /** Number of rows in the filtered result, shown next to the filter count. */
  filteredCount?: number;
}

const ActionButton: React.FC<{ action: TableAction; disabled?: boolean }> = ({ action, disabled }) => {
  const [busy, setBusy] = useState(false);
  const Icon = action.icon;
  return (
    <button
      type="button"
      disabled={disabled || busy}
      title={action.label}
      aria-label={action.label}
      onClick={async () => {
        setBusy(true);
        try {
          await action.onRun();
        } finally {
          setBusy(false);
        }
      }}
      className={cn(
        'h-8 px-2.5 rounded-control text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
        action.variant === 'primary' && 'bar-primary bg-[#E60000] hover:bg-[#BD0000] text-white',
        action.variant === 'destructive' && 'text-rose-600 hover:bg-rose-50',
        (!action.variant || action.variant === 'default') && 'text-[#333333] hover:bg-[#F2F2F2]',
      )}
    >
      {busy ? <DotsSpinner className="size-3.5" /> : <Icon className="w-3.5 h-3.5" />}
      <span className={action.variant === 'primary' ? 'hidden md:inline' : 'hidden xl:inline'}>{action.label}</span>
    </button>
  );
};

/**
 * Place it as the last child of the page, after the table card. It reserves a
 * constant-height strip (no layout shift) and sticks to the bottom of the
 * scroll viewport, so it stays centered in the content area next to the
 * sidebar and never sits on top of the pagination at the end of the page.
 */
export const FloatingActionBar: React.FC<FloatingActionBarProps> = ({
  selectedCount,
  onClearSelection,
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

  return (
    <div className="sticky bottom-3 z-30 h-12 mt-3 flex justify-center pointer-events-none" aria-live="polite">
      <div
        role="toolbar"
        aria-label="إجراءات الجدول"
        aria-hidden={!visible}
        className={cn(
          // One style in every state: solid green bar, no glow, white buttons with dark text side by side at the start (right), one close button at the end (left).
          'w-full max-w-4xl overflow-x-auto flex items-center justify-start gap-2 h-12 px-4 rounded-surface border-2 border-[#333333] bg-[#E60000] shadow-[0_8px_20px_-6px_rgba(23,33,47,0.45)] transition-[opacity,transform] duration-200 ease-out',
          '[&_button]:!rounded-surface [&_.bar-chip]:!rounded-surface [&_button]:!bg-white [&_button]:!text-[#333333] [&_button_svg]:!text-[#333333] [&_button:hover]:!bg-[#F2F2F2] [&_.bar-chip]:!bg-white [&_.bar-chip]:!text-[#333333] [&_.bar-chip_*]:!text-[#333333] [&_.bar-sep]:!bg-white/40',
          visible ? 'opacity-100 translate-y-0 pointer-events-auto' : 'opacity-0 translate-y-2 pointer-events-none',
        )}
      >
        {hasSelection && (
          <div className="bar-group flex items-center gap-1">
            <span className="bar-chip px-2 h-7 rounded-badge bg-[#F2F2F2] text-[#BD0000] text-xs font-bold flex items-center whitespace-nowrap">
              {selectedCount} محدد
            </span>
            {selActions.map((a) => (
              <ActionButton key={a.id} action={a} disabled={!hasSelection} />
            ))}
          </div>
        )}

        {hasSelection && hasFilters && <div className="bar-sep w-px h-6 bg-[#E6E6E6] mx-1 shrink-0" />}

        {hasFilters && (
          <div className="bar-group flex items-center gap-1">
            <span className="bar-chip px-2 h-7 rounded-badge bg-[#F2F2F2] text-[#333333] text-xs font-bold flex items-center gap-1 whitespace-nowrap">
              <Filter className="w-3 h-3 text-[#E60000]" />
              {activeFilterCount} فلتر
              {filteredCount !== undefined && <span className="hidden sm:inline font-normal text-[#666666]">({filteredCount} نتيجة)</span>}
            </span>
            {fActions.map((a) => (
              <ActionButton key={a.id} action={a} />
            ))}
          </div>
        )}

        {/* Closing the bar clears both the selection and the filters, so nothing keeps it open. */}
        <button
          type="button"
          onClick={() => {
            if (hasSelection) onClearSelection();
            if (hasFilters) onClearFilters();
          }}
          title="إغلاق الشريط"
          aria-label="إغلاق الشريط"
          className="mr-auto h-8 w-8 shrink-0 rounded-control flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
