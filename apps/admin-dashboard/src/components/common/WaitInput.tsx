import { useId, useState } from 'react';
import { cn } from 'cn';
import { Collapse } from '@/components/ui/collapse';
import { SearchSelect } from '@/components/common/SearchSelect';
import { FieldError, inputCls, integerDigits } from '@/components/common/form';
import { HOURS } from '@/components/common/HourSelect';
import { unitOf, WAIT_UNITS, type WaitUnit } from '@/lib/wait-words';

const NAMES: Record<WaitUnit, string> = { minute: 'دقيقة', hour: 'ساعة', day: 'يوم' };

/**
 * How long to wait, in every setting (owner, 2026-12-26): a number and its unit, never "1440
 * minutes". With `hourOfDay`, a wait of days may also end at a chosen hour: «بعد يوم، الساعة 4 PM».
 * `value` stays in `base`, as the server keeps it.
 */
export function WaitInput({
  label,
  hint,
  error,
  value,
  at,
  base,
  units,
  hourOfDay = false,
  onChange,
}: {
  label: string;
  hint?: string;
  error?: string;
  value: number;
  at?: number;
  base: 'minute' | 'hour';
  units: WaitUnit[];
  hourOfDay?: boolean;
  /** `at` comes back only for a wait of days. */
  onChange: (value: number, at?: number) => void;
}) {
  const id = useId();
  const minutes = Math.round(value * WAIT_UNITS[base]);
  const [picked, setPicked] = useState<WaitUnit>();
  // The unit pressed, until the value stops fitting it (an undo, another saved value).
  const unit = picked && minutes % WAIT_UNITS[picked] === 0 ? picked : unitOf(minutes, units);
  const count = minutes / WAIT_UNITS[unit];
  const send = (n: number, u: WaitUnit, hour = at) => onChange((n * WAIT_UNITS[u]) / WAIT_UNITS[base], u === 'day' ? hour : undefined);
  return (
    <div role="group" aria-labelledby={`${id}-label`} className="flex flex-col gap-1.5 max-w-sm">
      <label id={`${id}-label`} htmlFor={id} className="text-xs font-bold text-[var(--c-text-2)]">
        {label}
      </label>
      <div className="flex gap-1.5">
        <input
          id={id}
          value={count ? String(count) : ''}
          onChange={(e) => {
            setPicked(unit);
            send(Number(integerDigits(e.target.value)) || 0, unit);
          }}
          inputMode="numeric"
          placeholder="0"
          dir="ltr"
          aria-invalid={!!error}
          aria-describedby={`${id}-hint`}
          className={cn(inputCls, 'min-w-0 flex-1 text-right', error && '!border-rose-400')}
        />
        <div role="radiogroup" aria-label={`وحدة ${label}`} className="flex shrink-0 gap-1">
          {units.map((u) => (
            <button
              key={u}
              type="button"
              role="radio"
              aria-checked={unit === u}
              onClick={() => {
                setPicked(u);
                send(count, u);
              }}
              className={cn(
                'motion-micro motion-press px-3 rounded-control text-xs font-bold border cursor-pointer',
                unit === u
                  ? 'bg-[var(--c-brand)] text-[var(--c-on-brand)] border-transparent'
                  : 'bg-[var(--c-surface)] text-[var(--c-text)] border-[var(--c-line)] hover:bg-[var(--c-brand-soft)]',
              )}
            >
              {NAMES[u]}
            </button>
          ))}
        </div>
      </div>
      {hourOfDay && (
        <Collapse open={unit === 'day'} innerClassName="flex flex-col gap-1.5 pt-1">
          <span className="text-xs font-bold text-[var(--c-text-2)]">الساعة</span>
          <SearchSelect
            value={at === undefined ? 'same' : String(at)}
            onChange={(v) => send(count, 'day', v === 'same' ? undefined : Number(v))}
            options={[{ value: 'same', label: 'في نفس ساعة وصول الرسالة' }, ...HOURS]}
            label={`الساعة: ${label}`}
            placeholder="اختر الساعة"
          />
        </Collapse>
      )}
      {hint && (
        <span id={`${id}-hint`} className="text-[11px] text-[var(--c-muted)]">
          {hint}
        </span>
      )}
      <FieldError message={error} />
    </div>
  );
}
