import React from 'react';
import { cn } from 'cn';
import { notify } from '@/lib/notify';

/**
 * Building blocks of the full-width create and edit pages (and settings forms):
 * numbered step cards, labelled fields, the standard input classes and a number input with a unit.
 */

/** Standard text input (40px high). */
export const inputCls =
  'motion-micro h-10 w-full px-3 rounded-control border border-[#C8C8C8] bg-white text-sm text-[#333333] placeholder:text-[#737373] focus:outline-none focus:border-[#0F9D58] focus:ring-1 focus:ring-[#0F9D58]';
/** Multi-line input with the same look as `inputCls`. */
export const textareaCls = cn(inputCls, 'h-auto py-2 resize-y leading-relaxed');
/** Compact input (36px high, small text) for dense rows such as variant prices. */
export const smallInputCls = cn(inputCls, 'h-9 text-xs');

/** Dashed green "add a row" button under editable lists (variants, numbers, couriers, areas). */
/** A choice chip (period, coupon, size...), filled green when chosen. */
export const chipCls = (active: boolean) =>
  cn(
    'motion-micro px-3 py-1.5 rounded-control text-xs font-bold border cursor-pointer inline-flex items-center gap-1.5',
    active ? 'bg-[#0F9D58] text-white border-transparent' : 'bg-white text-[#333333] border-[#C8C8C8] hover:bg-[#EAF7F0]',
  );

export const addRowBtnCls =
  'motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-2 rounded-control text-xs font-bold border border-dashed border-[#0F9D58] text-[#0B5E3B] bg-[#EAF7F0]/50 hover:bg-[#EAF7F0] cursor-pointer';

/** Keeps digits and a decimal point only. */
export const decimalDigits = (v: string) => v.replace(/[^\d.]/g, '');
/** Keeps digits only. */
export const integerDigits = (v: string) => v.replace(/\D/g, '');

/** A section card of a create page: optional step number, title and hint, then its fields. */
export const Step: React.FC<{ n?: number; title: string; hint: string; children: React.ReactNode; className?: string }> = ({
  n,
  title,
  hint,
  children,
  className,
}) => (
  <section className={cn('motion-enter relative bg-white rounded-surface border border-[#C8C8C8] shadow-xs p-4 sm:p-5 space-y-4', className)}>
    <header className="flex items-start gap-3">
      {n !== undefined && (
        <span className="w-8 h-8 shrink-0 rounded-icon bg-[#0F9D58] text-white text-sm font-bold flex items-center justify-center">{n}</span>
      )}
      <div>
        <h2 className="text-sm sm:text-base font-bold text-[#333333]">{title}</h2>
        <p className="text-xs text-[#555555] mt-0.5">{hint}</p>
      </div>
    </header>
    {children}
  </section>
);

/** Errors of a form keyed by field name; an empty object means the form is valid. */
export type FieldErrors = Record<string, string>;

/**
 * Red error text shown right under its field. A message may hold several lines separated by a line break.
 * Renders nothing without a message.
 */
export const FieldError: React.FC<{ message?: string; className?: string }> = ({ message, className }) =>
  message ? (
    <span role="alert" data-field-error className={cn('motion-enter flex flex-col text-[11px] font-bold text-rose-600 leading-relaxed', className)}>
      {message.split('\n').map((line) => (
        <span key={line}>{line}</span>
      ))}
    </span>
  ) : null;

/** After a failed save, scrolls to the first field error so the user sees what to fix. */
/** Scrolls to the first field error and tells the user, in one notification, what needs fixing. */
export const scrollToFirstError = () =>
  // After React has drawn the errors; a timeout also runs when the tab is in the background.
  window.setTimeout(() => {
    const all = [...document.querySelectorAll('[data-field-error]')];
    all[0]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const first = (all[0] as HTMLElement | undefined)?.innerText.replace(/\s+/g, ' ').trim();
    notify.warning(all.length > 1 ? `راجع ${all.length} ${all.length === 2 ? 'حقلين' : all.length <= 10 ? 'حقول' : 'حقلًا'} قبل الحفظ` : 'راجع الحقل المحدد قبل الحفظ', { description: first || undefined, group: 'form-errors' });
  }, 0);

/** Shown instead of an edit page when the record does not exist (for example it was deleted). */
export const RecordNotFound: React.FC<{ message: string; backLabel: string; onBack: () => void }> = ({ message, backLabel, onBack }) => (
  <div className="bg-white rounded-surface border border-[#C8C8C8] p-8 text-center space-y-3">
    <p className="text-sm font-bold text-[#333333]">{message}</p>
    <button type="button" onClick={onBack} className="px-4 py-2 bg-[#0F9D58] text-white font-bold rounded-control text-xs cursor-pointer">
      {backLabel}
    </button>
  </div>
);

/** Cancel and save buttons at the bottom of a create or edit page. */
export const FormActions: React.FC<{ saveLabel: string; onSave: () => void; onCancel: () => void }> = ({ saveLabel, onSave, onCancel }) => (
  <div className="flex flex-wrap justify-end gap-2">
    <button
      type="button"
      onClick={onCancel}
      className="motion-micro motion-press px-5 py-2.5 bg-white text-[#333333] hover:bg-[#EAF7F0] border border-[#A8A8A8] text-sm font-bold rounded-control cursor-pointer"
    >
      إلغاء
    </button>
    <button
      type="button"
      onClick={onSave}
      className="motion-micro motion-press px-6 py-2.5 bg-[#0F9D58] text-white hover:bg-[#0B5E3B] text-sm font-bold rounded-control cursor-pointer"
    >
      {saveLabel}
    </button>
  </div>
);

/** Single choice shown as a row of buttons under a label; the chosen one is solid green. */
export const Chips: React.FC<{ label: string; options: { id: string; label: string }[]; value: string; onChange: (id: string) => void }> = ({
  label,
  options,
  value,
  onChange,
}) => (
  <div className="space-y-2">
    <span className="block text-xs font-bold text-[#555555]">{label}</span>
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
            value === o.id ? 'bg-[#0F9D58] text-white border-transparent' : 'bg-white text-[#333333] border-[#C8C8C8] hover:bg-[#EAF7F0]',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  </div>
);

/** Label above a control, with an optional hint and its error below it (red border while invalid). */
export const Field: React.FC<{ label: string; hint?: string; error?: string; children: React.ReactNode; className?: string }> = ({ label, hint, error, children, className }) => (
  <label className={cn('flex flex-col gap-1.5', error && '[&_input]:!border-rose-400 [&_textarea]:!border-rose-400', className)}>
    <span className="text-xs font-bold text-[#555555]">{label}</span>
    {children}
    {hint && <span className="text-[11px] text-[#737373]">{hint}</span>}
    <FieldError message={error} />
  </label>
);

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
    <span className={cn('absolute top-1/2 -translate-y-1/2 text-[#555555]', compact ? 'left-2.5 text-[11px]' : 'left-3 text-xs')}>{unit}</span>
  </div>
);
