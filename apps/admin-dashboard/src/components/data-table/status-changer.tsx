import { Check } from 'lucide-react';
import { cn } from 'cn';

export interface StatusOption {
  id: string;
  label: string;
  /** Solid background used when the option is selected (for example bg-[var(--c-brand)]). */
  solid: string;
}

/** Text on a filled choice: the theme's own fills turn light on dark (lime, grey), so white cannot be read on them. */
const textOn = (solid: string) =>
  solid.startsWith('bg-[var(--c-brand)') ? 'text-[var(--c-on-brand)]' : solid.startsWith('bg-[var(--c-') ? 'text-[var(--c-surface)]' : 'text-white';

/**
 * Status buttons: the selected one is filled with its color, the others are plain. `inline` (table accordions) puts the text on the right and the buttons beside it;
 * otherwise (floating windows) the title sits above the buttons.
 */
export function StatusChanger({
  title,
  options,
  value,
  onChange,
  inline,
  disabled,
}: {
  title: string;
  options: StatusOption[];
  value: string;
  onChange: (id: string) => void;
  inline?: boolean;
  disabled?: boolean;
}) {
  if (options.length === 0) return null; // an empty group (for example no couriers) shows nothing
  return (
    <div className={cn('motion-enter w-full text-xs', inline ? 'flex flex-wrap items-center gap-x-3 gap-y-2 text-right' : 'text-center')}>
      <p className={inline ? 'shrink-0 text-xs font-bold text-[var(--c-text-2)]' : 'text-[11px] text-[var(--c-text-2)] pb-1.5 mb-2.5 border-b border-[var(--c-brand)]/30'}>
        {title}
      </p>
      <div
        role="radiogroup"
        aria-label={title}
        className={cn('flex flex-wrap gap-1.5', !inline && 'justify-center')}
        onKeyDown={(e) => {
          if (disabled || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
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
        {options.map((o) => {
          const active = value === o.id;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              onClick={() => !active && onChange(o.id)}
              className={cn(
                'motion-micro motion-press px-3 py-1.5 rounded-control text-xs font-bold border cursor-pointer inline-flex items-center gap-1.5',
                active ? `${o.solid} ${textOn(o.solid)} border-transparent` : 'bg-[var(--c-surface)] text-[var(--c-text)] border-[var(--c-line)]',
              )}
            >
              {active && <Check className="w-3.5 h-3.5" />}
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
