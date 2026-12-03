import React, { useEffect, useRef, useState } from 'react';
import { cn } from 'cn';
import { notify } from '@/lib/notify';
import { latinDigits } from '@/lib/csv';
import { Check, X, type LucideIcon } from 'lucide-react';
import { cardIcon } from '@/components/common/card-icon';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { floatingCancelBtnCls, floatingSaveBtnCls } from '@/components/ui/floating-bar';
import { CornerActions } from '@/components/layout/BottomBars';

/**
 * Building blocks of the full-width create and edit pages (and settings forms):
 * numbered step cards, labelled fields, the standard input classes and a number input with a unit.
 */

/** Standard text input (40px high). */
export const inputCls =
  'motion-micro h-10 w-full px-3 rounded-control border border-[#D4D4D4] bg-white text-sm text-[#000000] placeholder:text-[#000000] focus:outline-none focus:border-[#1ED760] focus:ring-1 focus:ring-[#1ED760]';
/** Multi-line input with the same look as `inputCls`. */
export const textareaCls = cn(inputCls, 'h-auto py-2 resize-y leading-relaxed');
/** Compact input (36px high, small text) for dense rows such as variant prices. */
export const smallInputCls = cn(inputCls, 'h-9 text-xs');

/** Dashed green "add a row" button under editable lists (variants, numbers, couriers, areas). */
/** A choice chip (period, coupon, size...), filled green when chosen. */
export const chipCls = (active: boolean) =>
  cn(
    'motion-micro px-3 py-1.5 rounded-control text-xs font-bold border cursor-pointer inline-flex items-center gap-1.5',
    active ? 'bg-[#1DB954] text-[#000000] border-transparent' : 'bg-white text-[#000000] border-[#D4D4D4] hover:bg-[#F2F2F2]',
  );

export const addRowBtnCls =
  'motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-2 rounded-control text-xs font-bold border border-dashed border-[#1ED760] text-[#000000] bg-[#F2F2F2] hover:bg-[#F2F2F2] cursor-pointer';

/**
 * Keeps digits and one decimal point only (Arabic-Indic digits typed are turned into English ones);
 * a second point is dropped, so "12.5.0" never reaches a save as a number that reads as nothing.
 */
export const decimalDigits = (v: string) => {
  const s = latinDigits(v).replace(/[^\d.]/g, '');
  const dot = s.indexOf('.');
  return dot < 0 ? s : s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, '');
};
/** Keeps digits only (Arabic-Indic digits typed are turned into English ones). */
export const integerDigits = (v: string) => latinDigits(v).replace(/\D/g, '');

/** A section card of a create page: an icon (or step number), title and hint on a light band at the
 *  top (owner, 2026-12-04), then its fields. The icon follows the title (cardIcon) unless given. */
export const Step: React.FC<{ n?: number; title: string; hint: string; children: React.ReactNode; className?: string; icon?: LucideIcon }> = ({
  n,
  title,
  hint,
  children,
  className,
  icon,
}) => {
  const Icon = icon ?? cardIcon(title);
  return (
    <section className={cn('motion-enter relative bg-white rounded-surface border border-[#D4D4D4] shadow-xs p-4 sm:p-5 space-y-4 overflow-hidden', className)}>
      <header className="flex items-start gap-3 -mx-4 sm:-mx-5 -mt-4 sm:-mt-5 px-4 sm:px-5 py-3 bg-[#F2F2F2] border-b border-[#D4D4D4]">
        {n !== undefined ? (
          <span className="w-8 h-8 shrink-0 rounded-icon bg-[#000000] text-[#1ED760] text-sm font-bold flex items-center justify-center">{n}</span>
        ) : (
          <span className="w-8 h-8 shrink-0 rounded-icon bg-[#000000] flex items-center justify-center">
            <Icon className="w-4 h-4 text-[#1ED760]" aria-hidden="true" />
          </span>
        )}
        <div>
          <h2 className="text-sm sm:text-base font-bold text-[#000000]">{title}</h2>
          <p className="text-xs text-[#000000] mt-0.5">{hint}</p>
        </div>
      </header>
      {children}
    </section>
  );
};

/** Errors of a form keyed by field name; an empty object means the form is valid. */
export type FieldErrors = Record<string, string>;

/**
 * Red error text shown right under its field. A message may hold several lines separated by a line break.
 * Renders nothing without a message.
 */
export const FieldError: React.FC<{ message?: string; className?: string }> = ({ message, className }) =>
  message ? (
    <span role="alert" data-field-error className={cn('motion-enter flex flex-col text-[11px] font-bold text-[#C62828] leading-relaxed', className)}>
      {message.split('\n').map((line) => (
        <span key={line}>{line}</span>
      ))}
    </span>
  ) : null;

/** After a failed save, scrolls to the first field error so the user sees what to fix. */
/** Scrolls to the first field error and tells the user, in one notification, what needs fixing. */
export const scrollToFirstError = () => {
  window.dispatchEvent(new Event(FORM_ERRORS_EVENT));
  return (
    // After React has drawn the errors; a timeout also runs when the tab is in the background.
    window.setTimeout(() => {
      const all = [...document.querySelectorAll('[data-field-error]')];
      all[0]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const first = (all[0] as HTMLElement | undefined)?.innerText.replace(/\s+/g, ' ').trim();
      notify.warning(all.length > 1 ? `راجع ${all.length} ${all.length === 2 ? 'حقلين' : all.length <= 10 ? 'حقول' : 'حقلًا'} قبل الحفظ` : 'راجع الحقل المحدد قبل الحفظ', {
        description: first || undefined,
        group: 'form-errors',
      });
    }, 0)
  );
};

/** Shown instead of an edit page when the record does not exist (for example it was deleted). */
export const RecordNotFound: React.FC<{ message: string; backLabel: string; onBack: () => void }> = ({ message, backLabel, onBack }) => (
  <div className="bg-white rounded-surface border border-[#D4D4D4] p-8 text-center space-y-3">
    <p className="text-sm font-bold text-[#000000]">{message}</p>
    <button type="button" onClick={onBack} className="px-4 py-2 bg-[#1DB954] text-[#000000] font-bold rounded-control text-xs cursor-pointer">
      {backLabel}
    </button>
  </div>
);

/**
 * The floating save and cancel buttons of every form (create and edit pages, settings tabs, settings
 * cards), floating on their own with no bar behind them (owner, 2026-11-29; look in `floating-bar.ts`).
 *
 * Place it as the last child of the form's container (the page's root `div`, or the card).
 * The buttons are drawn by `BottomBar` at the very bottom of the screen, inside the content area
 * (never over the sidebar), on the left (RTL end). Where it is placed it leaves a spacer as tall as
 * the buttons, so at the end of the page the last field stays above them.
 * Next to a table `FloatingActionBar` the two stack, never overlap.
 * `disabled` (nothing changed) disables both buttons; `saving` shows `DotsSpinner` while the save runs.
 */
export const FormActions: React.FC<{
  saveLabel: string;
  onSave: () => void;
  onCancel?: () => void;
  cancelLabel?: string;
  saving?: boolean;
  disabled?: boolean;
  note?: string;
}> = ({ saveLabel, onSave, onCancel, cancelLabel = 'إلغاء', saving, disabled, note }) => {
  // The cancel / undo button shows only once something was really changed or typed in this form
  // (owner, 2026-12-04): a field typed in, a choice changed, or the form's own changed flag.
  const marker = useRef<HTMLSpanElement>(null);
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    const form = marker.current?.parentElement;
    if (!form) return;
    const mark = () => setTouched(true);
    form.addEventListener('input', mark);
    form.addEventListener('change', mark);
    const onClick = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest('[role="switch"], [role="radio"], [role="checkbox"], [role="option"]')) mark();
    };
    form.addEventListener('click', onClick);
    return () => {
      form.removeEventListener('input', mark);
      form.removeEventListener('change', mark);
      form.removeEventListener('click', onClick);
    };
  }, []);
  const showCancel = onCancel && !disabled && touched;
  return (
    <>
      <span ref={marker} hidden />
      <CornerActions spacer="h-14">
        <div role="toolbar" aria-label="حفظ النموذج" className="motion-enter flex flex-wrap items-center justify-end gap-2">
          {note && (
            <span role="status" className="motion-enter px-3 py-1.5 rounded-bar bg-white border border-[#D4D4D4] text-xs font-bold text-[#000000]">
              {note}
            </span>
          )}
          {showCancel && (
            <button
              type="button"
              onClick={() => {
                setTouched(false);
                onCancel();
              }}
              disabled={saving}
              className={cn(floatingCancelBtnCls, 'motion-enter pointer-events-auto')}
            >
              <X className="w-4 h-4" />
              {cancelLabel}
            </button>
          )}
          <button type="button" onClick={onSave} disabled={disabled || saving} className={cn(floatingSaveBtnCls, 'pointer-events-auto')}>
            {saving ? <DotsSpinner /> : <Check className="w-4 h-4" />}
            {saveLabel}
          </button>
        </div>
      </CornerActions>
    </>
  );
};

/** Single choice shown as a row of buttons under a label; the chosen one is solid green. */
export const Chips: React.FC<{ label: string; options: { id: string; label: string }[]; value: string; onChange: (id: string) => void }> = ({
  label,
  options,
  value,
  onChange,
}) => (
  <div className="space-y-2">
    <span className="block text-xs font-bold text-[#000000]">{label}</span>
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            'motion-micro motion-press px-3 py-2 rounded-control text-xs font-bold border cursor-pointer',
            value === o.id ? 'bg-[#1DB954] text-[#000000] border-transparent' : 'bg-white text-[#000000] border-[#D4D4D4] hover:bg-[#F2F2F2]',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  </div>
);

/** Fired by every failed save, so fields show their errors again after being edited. */
const FORM_ERRORS_EVENT = 'koko-form-errors';

/**
 * Shows every field's error again after a failed try whose own notification is already shown (a
 * server refusal): without it a field edited since the last try keeps its unchanged error hidden.
 */
export const reshowFieldErrors = () => window.dispatchEvent(new Event(FORM_ERRORS_EVENT));

/**
 * Label above a control, with an optional hint and its error below it (red border while invalid).
 * The error hides as soon as the field is edited (owner's review G-4) and shows again on the next
 * failed save.
 */
export const Field: React.FC<{ label: string; hint?: string; error?: string; children: React.ReactNode; className?: string }> = ({ label, hint, error, children, className }) => {
  const [edited, setEdited] = React.useState(false);
  React.useEffect(() => setEdited(false), [error]);
  React.useEffect(() => {
    const reset = () => setEdited(false);
    window.addEventListener(FORM_ERRORS_EVENT, reset);
    return () => window.removeEventListener(FORM_ERRORS_EVENT, reset);
  }, []);
  const shown = edited ? undefined : error;
  return (
    <label
      onInput={() => error && setEdited(true)}
      onChange={() => error && setEdited(true)}
      className={cn('flex flex-col gap-1.5', shown && '[&_input]:!border-[#000000] [&_textarea]:!border-[#000000]', className)}
    >
      <span className="text-xs font-bold text-[#000000]">{label}</span>
      {children}
      {hint && <span className="text-[11px] text-[#000000]">{hint}</span>}
      <FieldError message={shown} />
    </label>
  );
};

/**
 * Number input with its unit shown inside on the left (ج.م, جرام, سم, %).
 * `compact` uses the small input for dense rows.
 */
export const UnitInput: React.FC<{
  value: string;
  onChange: (v: string) => void;
  unit: string;
  label?: string;
  integer?: boolean;
  compact?: boolean;
  className?: string;
}> = ({ value, onChange, unit, label, integer, compact, className }) => (
  <div className={cn('relative', className)}>
    <input
      value={value}
      onChange={(e) => onChange(integer ? integerDigits(e.target.value) : decimalDigits(e.target.value))}
      inputMode={integer ? 'numeric' : 'decimal'}
      placeholder="0"
      aria-label={label}
      className={compact ? cn(smallInputCls, 'pl-11') : cn(inputCls, 'pl-12')}
    />
    <span className={cn('absolute top-1/2 -translate-y-1/2 text-[#000000]', compact ? 'left-2.5 text-[11px]' : 'left-3 text-xs')}>{unit}</span>
  </div>
);
