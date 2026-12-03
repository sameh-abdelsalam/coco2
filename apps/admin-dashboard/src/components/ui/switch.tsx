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

/** Shared on/off switch: the darker brand green (#3A4EFB) when on, grey when off. */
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
        <span className="block text-sm font-bold text-[#252943]">{label}</span>
        {description && <span className="block text-xs text-[#252943] mt-0.5">{description}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        data-checked={checked}
        className="ui-switch motion-micro shrink-0 cursor-pointer disabled:cursor-not-allowed"
      >
        <span className="ui-switch-knob" />
      </button>
    </label>
  );
}
