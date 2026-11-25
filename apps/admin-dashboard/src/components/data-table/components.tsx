import React, { useEffect, useRef, useState } from 'react';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import type { LucideIcon } from 'lucide-react';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { AlertTriangle, CheckCircle2, Filter, Search, X, XCircle } from 'lucide-react';
import { cn } from 'cn';
import { usePresence } from '@/hooks/use-presence';
import type { HeaderCheckState } from './use-row-selection';
import { notify } from '@/lib/notify';

/* ------------------------------------------------------------------ */
/* Checkbox (supports the indeterminate state)                         */
/* ------------------------------------------------------------------ */

interface SelectionCheckboxProps {
  state: HeaderCheckState | boolean;
  onChange: () => void;
  label: string;
}

export const SelectionCheckbox: React.FC<SelectionCheckboxProps> = ({ state, onChange, label }) => {
  const ref = useRef<HTMLInputElement>(null);
  const checked = state === true || state === 'checked';
  const indeterminate = state === 'indeterminate';
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={label}
      aria-checked={indeterminate ? 'mixed' : checked}
      checked={checked}
      onChange={onChange}
      onClick={(e) => e.stopPropagation()}
      className="w-4 h-4 rounded-badge accent-[#00A844] cursor-pointer align-middle"
    />
  );
};

/** Class to add on a selected <tr>. */
export const selectedRowClass = 'bg-[#E5F5EB]';

/* ------------------------------------------------------------------ */
/* Toolbar: search on the right (RTL), primary create button on left   */
/* ------------------------------------------------------------------ */

interface DataTableToolbarProps {
  search: string;
  onSearchChange: (v: string) => void;
  searchPlaceholder: string;
  primaryAction?: { label: string; icon: LucideIcon; onClick: () => void };
  children?: React.ReactNode;
}

export const DataTableToolbar: React.FC<DataTableToolbarProps> = ({
  search,
  onSearchChange,
  searchPlaceholder,
  primaryAction,
  children,
}) => (
  <div className="bg-white rounded-surface p-3 sm:p-3.5 border border-[#C5CED9] shadow-xs flex flex-col md:flex-row items-center justify-between gap-3">
    <div className="relative w-full md:w-96">
      <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#68778A]" />
      <input
        type="search"
        value={search}
        onChange={(e) => onSearchChange(e.target.value)}
        placeholder={searchPlaceholder}
        className="w-full h-9 pr-10 pl-4 rounded-container bg-white border border-[#C5CED9] text-xs text-[#17212F] placeholder:text-[#68778A] focus:outline-none focus:border-[#00A844] focus:ring-1 focus:ring-[#00A844] font-['flat-jooza'] shadow-2xs"
      />
    </div>
    <div className="flex items-center gap-2.5 w-full md:w-auto shrink-0 justify-end">
      {children}
      {primaryAction && (
        <button
          type="button"
          onClick={primaryAction.onClick}
          className="w-full md:w-auto justify-center bg-[#00A844] hover:bg-[#008F3A] text-white text-xs font-bold px-4 py-2 rounded-control flex items-center gap-1.5 cursor-pointer shadow-xs"
        >
          <primaryAction.icon className="w-3.5 h-3.5" />
          <span>{primaryAction.label}</span>
        </button>
      )}
    </div>
  </div>
);

/* ------------------------------------------------------------------ */
/* Dialog shell, confirm dialog and action result dialog               */
/* ------------------------------------------------------------------ */

const DialogShell: React.FC<{ onClose: () => void; state: 'open' | 'closed'; children: React.ReactNode }> = ({
  onClose,
  state,
  children,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <ModalOverlay>
<div
      data-state={state}
      className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 font-['flat-jooza'] z-[100] backdrop-blur-sm"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        data-state={state}
        className="motion-dialog bg-white rounded-surface border border-[#C5CED9] shadow-xl max-w-md w-full overflow-hidden"
      >
        {children}
      </div>
    </div>
</ModalOverlay>
  );
};

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  /** Notification shown after confirming. By default a delete ("حذف ...") shows "تم حذف ..."; pass false for none. */
  doneMessage?: string | false;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel,
  destructive,
  onConfirm,
  onCancel,
  doneMessage,
}) => {
  const confirm = () => {
    onConfirm();
    const msg = doneMessage ?? (confirmLabel.startsWith('حذف') ? `تم ${confirmLabel}` : undefined);
    if (msg) notify.success(msg);
  };
  // Freeze the content while the dialog plays its exit animation: callers usually clear the
  // data behind title/description on close, and the text must not change while it fades out.
  const presence = usePresence(open ? { title, description, confirmLabel, destructive } : null);
  if (!presence.mounted) return null;
  ({ title, description, confirmLabel, destructive } = presence.value);
  const closing = presence.state === 'closed';
  return (
    <DialogShell onClose={closing ? () => {} : onCancel} state={presence.state}>
      <div className="p-5 flex items-start gap-3">
        <div
          className={cn(
            'w-9 h-9 rounded-icon flex items-center justify-center shrink-0',
            destructive ? 'bg-rose-50 text-rose-600' : 'bg-[#E5F5EB] text-[#00A844]',
          )}
        >
          <AlertTriangle className="w-4 h-4" />
        </div>
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-[#17212F]">{title}</h3>
          <div className="text-xs text-[#526174] leading-relaxed">{description}</div>
        </div>
      </div>
      <div className="px-5 py-3 bg-[#F1F4F7] border-t border-[#C5CED9] flex justify-start gap-2">
        <button
          type="button"
          autoFocus
          disabled={closing}
          onClick={confirm}
          className={cn(
            'px-4 py-2 rounded-control text-xs font-bold text-white cursor-pointer',
            destructive ? 'bg-rose-600 hover:bg-rose-700' : 'bg-[#00A844] hover:bg-[#008F3A]',
          )}
        >
          {confirmLabel}
        </button>
        <button
          type="button"
          disabled={closing}
          onClick={onCancel}
          className="px-4 py-2 rounded-control text-xs font-bold bg-white border border-[#C5CED9] text-[#17212F] hover:bg-[#F1F4F7] cursor-pointer"
        >
          إلغاء
        </button>
      </div>
    </DialogShell>
  );
};

export interface ActionResult {
  title: string;
  succeeded: { id: string; label: string }[];
  failed: { id: string; label: string; reason: string }[];
}

export const ActionResultDialog: React.FC<{ result: ActionResult | null; onClose: () => void }> = ({
  result: resultProp,
  onClose,
}) => {
  const presence = usePresence(resultProp);
  if (!presence.mounted) return null;
  const result = presence.value;
  return (
    <DialogShell onClose={onClose} state={presence.state}>
      <div className="p-5 border-b border-[#C5CED9]">
        <h3 className="text-sm font-bold text-[#17212F]">{result.title}</h3>
        <p className="text-xs text-[#526174] mt-1">
          نجح {result.succeeded.length} ، فشل {result.failed.length}
        </p>
      </div>
      <div className="p-5 space-y-2 max-h-72 overflow-y-auto text-xs">
        {result.succeeded.map((s) => (
          <div key={s.id} className="flex items-center gap-2 text-[#007E33]">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span className="font-bold">{s.label}</span>
          </div>
        ))}
        {result.failed.map((f) => (
          <div key={f.id} className="flex items-center gap-2 text-rose-700">
            <XCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="font-bold">{f.label}</span>
            <span className="text-[#526174]">{f.reason}</span>
          </div>
        ))}
      </div>
      <div className="px-5 py-3 bg-[#F1F4F7] border-t border-[#C5CED9] flex justify-start">
        <button
          type="button"
          autoFocus
          onClick={onClose}
          className="px-4 py-2 rounded-control text-xs font-bold bg-white border border-[#C5CED9] text-[#17212F] hover:bg-[#F1F4F7] cursor-pointer"
        >
          إغلاق
        </button>
      </div>
    </DialogShell>
  );
};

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
        action.variant === 'primary' && 'bar-primary bg-[#00A844] hover:bg-[#008F3A] text-white',
        action.variant === 'destructive' && 'text-rose-600 hover:bg-rose-50',
        (!action.variant || action.variant === 'default') && 'text-[#17212F] hover:bg-[#F1F4F7]',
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
          'w-full max-w-4xl overflow-x-auto flex items-center justify-start gap-2 h-12 px-4 rounded-surface border-2 border-[#17212F] bg-[#00A844] shadow-[0_8px_20px_-6px_rgba(23,33,47,0.45)] transition-[opacity,transform] duration-200 ease-out',
          '[&_button]:!rounded-surface [&_.bar-chip]:!rounded-surface [&_button]:!bg-white [&_button]:!text-[#17212F] [&_button_svg]:!text-[#17212F] [&_button:hover]:!bg-[#E5F5EB] [&_.bar-chip]:!bg-white [&_.bar-chip]:!text-[#17212F] [&_.bar-chip_*]:!text-[#17212F] [&_.bar-sep]:!bg-white/40',
          visible ? 'opacity-100 translate-y-0 pointer-events-auto' : 'opacity-0 translate-y-2 pointer-events-none',
        )}
      >
        {hasSelection && (
          <div className="bar-group flex items-center gap-1">
            <span className="bar-chip px-2 h-7 rounded-badge bg-[#E5F5EB] text-[#007E33] text-xs font-bold flex items-center whitespace-nowrap">
              {selectedCount} محدد
            </span>
            {selActions.map((a) => (
              <ActionButton key={a.id} action={a} disabled={!hasSelection} />
            ))}
          </div>
        )}

        {hasSelection && hasFilters && <div className="bar-sep w-px h-6 bg-[#C5CED9] mx-1 shrink-0" />}

        {hasFilters && (
          <div className="bar-group flex items-center gap-1">
            <span className="bar-chip px-2 h-7 rounded-badge bg-[#F1F4F7] text-[#17212F] text-xs font-bold flex items-center gap-1 whitespace-nowrap">
              <Filter className="w-3 h-3 text-[#00A844]" />
              {activeFilterCount} فلتر
              {filteredCount !== undefined && <span className="hidden sm:inline font-normal text-[#526174]">({filteredCount} نتيجة)</span>}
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
