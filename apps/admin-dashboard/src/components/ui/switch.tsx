import { cn } from 'cn';

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  /** Optional text shown next to the switch. */
  description?: string;
  className?: string;
  /** Greyed out and not clickable (for example when a required connection is missing). */
  disabled?: boolean;
  /** Only the switch is shown (table cells); the label stays for screen readers. */
  hideLabel?: boolean;
}

/** Shared on/off switch: brand green when on, grey when off. */
export function Switch({ checked, onChange, label, description, className, disabled, hideLabel }: SwitchProps) {
  return (
    <label
      className={cn(
        'flex items-start select-none',
        hideLabel ? 'justify-center' : 'justify-between gap-4',
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
        className,
      )}
    >
      <span className={hideLabel ? 'sr-only' : 'min-w-0'}>
        <span className="block text-sm font-bold text-[var(--c-text)]">{label}</span>
        {description && <span className="block text-xs text-[var(--c-text-2)] mt-0.5">{description}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'motion-micro relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 border-transparent cursor-pointer disabled:cursor-not-allowed',
          checked ? 'bg-[var(--c-brand)]' : 'bg-[var(--c-line)]',
        )}
      >
        <span className={cn('motion-micro inline-block h-5 w-5 rounded-full bg-[var(--c-surface)] shadow-sm', checked ? '-translate-x-5' : 'translate-x-0')} />
      </button>
    </label>
  );
}
