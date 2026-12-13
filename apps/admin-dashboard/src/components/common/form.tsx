import React from 'react';
import { cn } from 'cn';
import { decimalText, latinDigits } from '@/lib/csv';
import { PHONE_ERROR } from '@/lib/phone';
import { Check, Eye, EyeOff, X } from 'lucide-react';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import type { Section } from '@/lib/section-save';

/**
 * Building blocks of the full-width create and edit pages (and settings forms):
 * labelled fields, the standard input classes and a number input with a unit.
 */

/** Standard text input (40px high). */
export const inputCls =
  'motion-micro h-10 w-full px-3 rounded-control border border-[var(--c-line)] bg-[var(--c-surface)] text-sm text-[var(--c-text)] placeholder:text-[var(--c-muted)] focus:outline-none focus:border-[var(--c-brand)] focus:ring-1 focus:ring-[var(--c-brand)]';
/** Multi-line input with the same look as `inputCls`. */
export const textareaCls = cn(inputCls, 'h-auto py-2 resize-y leading-relaxed');
/** Compact input (36px high, small text) for dense rows such as variant prices. */
export const smallInputCls = cn(inputCls, 'h-9 text-xs');

/** Dashed green "add a row" button under editable lists (variants, numbers, couriers, areas). */
/** A choice chip (period, coupon, size...), filled green when chosen. */
export const chipCls = (active: boolean) =>
  cn(
    'motion-micro px-3 py-1.5 rounded-control text-xs font-bold border cursor-pointer inline-flex items-center gap-1.5',
    active ? 'bg-[var(--c-brand)] text-[var(--c-on-brand)] border-transparent' : 'bg-[var(--c-surface)] text-[var(--c-text)] border-[var(--c-line)] hover:bg-[var(--c-brand-soft)]',
  );

export const addRowBtnCls =
  'motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-2 rounded-control text-xs font-bold border border-dashed border-[var(--c-brand)] text-[var(--c-brand)] bg-[var(--c-brand-soft)]/50 hover:bg-[var(--c-brand-soft)] cursor-pointer';

/**
 * Keeps digits and one decimal point only (Arabic-Indic digits typed are turned into English ones);
 * a second point is dropped, so "12.5.0" never reaches a save as a number that reads as nothing.
 */
export const decimalDigits = (v: string) => {
  const s = decimalText(v).replace(/[^\d.]/g, '');
  const dot = s.indexOf('.');
  return dot < 0 ? s : s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, '');
};
/** Keeps digits only (Arabic-Indic digits typed are turned into English ones). */
export const integerDigits = (v: string) => latinDigits(v).replace(/\D/g, '');

/** Errors of a form keyed by field name; an empty object means the form is valid. */
export type FieldErrors = Record<string, string>;

/**
 * Red error text shown right under its field. A message may hold several lines separated by a line break.
 * The wrong-phone error is drawn in joined letters (ss01) wherever it appears (owner, 2026-12-13).
 * Renders nothing without a message.
 */
export const FieldError: React.FC<{ message?: string; className?: string; id?: string }> = ({ message, className, id }) =>
  message ? (
    <span
      id={id}
      role="alert"
      data-field-error
      className={cn('motion-enter flex flex-col text-[11px] font-bold text-rose-600 leading-relaxed', message === PHONE_ERROR && "[font-feature-settings:'ss01']", className)}
    >
      {message.split('\n').map((line, i) => (
        <span key={`${line}-${i}`}>{line}</span>
      ))}
    </span>
  ) : null;

/** After a failed save, scrolls to the first field error so the user sees what to fix; no side notification (owner, 2026-12-13). */
export const scrollToFirstError = () => {
  window.dispatchEvent(new Event(FORM_ERRORS_EVENT));
  return (
    // After React has drawn the errors; a timeout also runs when the tab is in the background.
    window.setTimeout(() => {
      const all = [...document.querySelectorAll<HTMLElement>('[data-field-error]')].filter((el) => el.offsetParent !== null);
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      all[0]?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
      // Focus the field itself, so keyboard and screen-reader users land where the fix is.
      all[0]?.closest('label')?.querySelector<HTMLElement>('input, textarea, select, button, [tabindex]')?.focus({ preventScroll: true });
    }, 0)
  );
};

/** Shown instead of an edit page when the record does not exist (for example it was deleted). */
export const RecordNotFound: React.FC<{ message: string; backLabel: string; onBack: () => void }> = ({ message, backLabel, onBack }) => (
  <div className="bg-[var(--c-surface)] rounded-surface border border-[var(--c-line)] p-8 text-center space-y-3">
    <p className="text-sm font-bold text-[var(--c-text)]">{message}</p>
    <button type="button" onClick={onBack} className="px-4 py-2 bg-[var(--c-brand)] text-[var(--c-on-brand)] font-bold rounded-control text-xs cursor-pointer">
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
const actionBtnBase =
  'motion-micro motion-press inline-flex items-center justify-center gap-1.5 h-10 rounded-control text-sm font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

/** Save: solid brand green with white text, at the end (the left) of the card it belongs to. */
const saveBtnCls = `${actionBtnBase} px-5 bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)]`;

/** Cancel, next to save: white with the strong border and dark text. */
const cancelBtnCls = `${actionBtnBase} px-4 bg-[var(--c-surface)] text-[var(--c-text)] border border-[var(--c-line-strong)] hover:bg-[var(--c-brand-soft)]`;

export const FormActions: React.FC<{
  saveLabel: string;
  onSave: () => void;
  onCancel?: () => void;
  cancelLabel?: string;
  saving?: boolean;
  disabled?: boolean;
  note?: string;
  /** There are edits that were not saved yet: says so next to the button (owner, 2026-12-04). */
  dirty?: boolean;
  /** A second action, between cancel and save (a landing page: preview). */
  secondary?: { label: string; onClick: () => void };
}> = ({ saveLabel, onSave, onCancel, cancelLabel = 'إلغاء', saving, disabled, note, dirty, secondary }) => {
  // A double press must not save twice even when the caller has not raised `saving` yet.
  const pressed = React.useRef(false);
  const save = () => {
    if (pressed.current) return;
    pressed.current = true;
    window.setTimeout(() => (pressed.current = false), 600);
    onSave();
  };
  return (
    <div role="toolbar" aria-label="حفظ النموذج" className="flex flex-wrap items-center justify-end gap-2 pt-1">
      {note ? (
        <span role="status" className="motion-enter text-xs font-bold text-[var(--c-brand)]">
          {note}
        </span>
      ) : (
        dirty &&
        !saving && (
          <span role="status" className="motion-enter text-xs font-bold text-amber-700">
            تعديلات لم تُحفظ بعد
          </span>
        )
      )}
      {onCancel && (
        <button type="button" onClick={onCancel} disabled={disabled || saving} className={cancelBtnCls}>
          <X className="w-4 h-4" />
          {cancelLabel}
        </button>
      )}
      {secondary && (
        <button type="button" onClick={secondary.onClick} disabled={disabled || saving} className={cancelBtnCls}>
          <Eye className="w-4 h-4" />
          {secondary.label}
        </button>
      )}
      <button type="button" onClick={save} disabled={disabled || saving} className={saveBtnCls}>
        {saving ? <DotsSpinner /> : <Check className="w-4 h-4" />}
        {saveLabel}
      </button>
    </div>
  );
};

/**
 * The save row of one container (owner, 2026-12-04): it sits at the end of the container it belongs
 * to, on the left, saves that container's fields only, and says when edits were not saved yet.
 * "تراجع" puts the container back to what the server holds without touching the rest of the page.
 */
export const SectionActions: React.FC<{ saveLabel?: string; section: Section }> = ({ saveLabel = 'حفظ', section }) => (
  <FormActions
    saveLabel={saveLabel}
    onSave={section.onSave}
    onCancel={section.onCancel}
    cancelLabel="تراجع"
    disabled={!section.dirty}
    saving={section.saving}
    note={section.note}
    dirty={section.dirty}
  />
);

/** Single choice shown as a row of buttons under a label; the chosen one is solid green. */
export const Chips: React.FC<{ label: string; options: { id: string; label: string }[]; value: string; onChange: (id: string) => void }> = ({
  label,
  options,
  value,
  onChange,
}) => (
  <div className="space-y-2">
    <span className="block text-xs font-bold text-[var(--c-text-2)]">{label}</span>
    <div
      role="radiogroup"
      aria-label={label}
      className="flex flex-wrap gap-1.5"
      onKeyDown={(e) => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
        const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
        const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
        if (at < 0) return;
        e.preventDefault();
        const step = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? 1 : -1;
        const next = buttons[(at + step + buttons.length) % buttons.length];
        next.focus();
        next.click();
      }}
    >
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => value !== o.id && onChange(o.id)}
          className={cn(
            'motion-micro motion-press px-3 py-2 rounded-control text-xs font-bold border cursor-pointer',
            value === o.id
              ? 'bg-[var(--c-brand)] text-[var(--c-on-brand)] border-transparent'
              : 'bg-[var(--c-surface)] text-[var(--c-text)] border-[var(--c-line)] hover:bg-[var(--c-brand-soft)]',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  </div>
);

/** Fired by every failed save, so fields show their errors again after being edited. */
const FORM_ERRORS_EVENT = 'coco-form-errors';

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
  const hintId = React.useId();
  const errorId = React.useId();
  const describedBy = [hint ? hintId : null, shown ? errorId : null].filter(Boolean).join(' ') || undefined;
  const control =
    React.isValidElement(children) && describedBy
      ? React.cloneElement(children as React.ReactElement<Record<string, unknown>>, {
          'aria-invalid': shown ? true : (children.props as Record<string, unknown>)['aria-invalid'],
          'aria-describedby': [(children.props as Record<string, unknown>)['aria-describedby'], describedBy].filter(Boolean).join(' '),
        })
      : children;
  return (
    <label
      onInput={() => error && setEdited(true)}
      onChange={() => error && setEdited(true)}
      className={cn('flex flex-col gap-1.5', shown && '[&_input]:!border-rose-400 [&_textarea]:!border-rose-400', className)}
    >
      <span className="text-xs font-bold text-[var(--c-text-2)]">{label}</span>
      {control}
      {hint && (
        <span id={hintId} className="text-[11px] text-[var(--c-muted)]">
          {hint}
        </span>
      )}
      <FieldError id={errorId} message={shown} />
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
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}> = ({ value, onChange, unit, label, integer, compact, className, 'aria-invalid': ariaInvalid, 'aria-describedby': ariaDescribedBy }) => (
  <div className={cn('relative', className)}>
    <input
      value={value}
      onChange={(e) => onChange(integer ? integerDigits(e.target.value) : decimalDigits(e.target.value))}
      inputMode={integer ? 'numeric' : 'decimal'}
      placeholder="0"
      dir="ltr"
      aria-label={label}
      aria-invalid={ariaInvalid}
      aria-describedby={ariaDescribedBy}
      className={compact ? cn(smallInputCls, 'pl-11 text-right') : cn(inputCls, 'pl-12 text-right')}
    />
    <span className={cn('absolute top-1/2 -translate-y-1/2 text-[var(--c-text-2)]', compact ? 'left-2.5 text-[11px]' : 'left-3 text-xs')}>{unit}</span>
  </div>
);

/**
 * Password box with a show/hide button that is always there (owner, 2026-12-13), not only while typing. Takes the
 * input's own props; `wrapperClassName` sizes the box (e.g. max-w-sm).
 */
export function PasswordInput({ wrapperClassName, className, ...props }: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> & { wrapperClassName?: string }) {
  const [shown, setShown] = React.useState(false);
  return (
    <div className={cn('relative w-full', wrapperClassName)}>
      <input {...props} type={shown ? 'text' : 'password'} dir="ltr" className={cn(inputCls, 'pr-10', className)} />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
        aria-pressed={shown}
        className="motion-micro absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--c-muted)] hover:text-[var(--c-text)] cursor-pointer"
      >
        {shown ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      </button>
    </div>
  );
}
