import { AlertTriangle } from 'lucide-react';
import { cn } from 'cn';

/** Status tabs with live counters, without a container. Generic over the tab id so typed page state fits. */
export const StatusTabs = <Id extends string>({
  tabs,
  value,
  onChange,
}: {
  /** `attention`: the tab of items that wait for the merchant, in amber with a warning icon. */
  tabs: { id: Id; label: string; count: number; attention?: boolean }[];
  value: Id;
  onChange: (id: Id) => void;
}) => (
  <div className="flex flex-wrap items-center gap-1.5 py-0.5">
    {tabs.map((t) => {
      const sel = value === t.id;
      return (
        <button
          key={t.id}
          type="button"
          aria-pressed={sel}
          onClick={() => onChange(t.id)}
          className={cn(
            'px-2.5 py-1 rounded-control text-xs font-bold motion-micro flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs border',
            t.attention
              ? sel
                ? 'bg-amber-500 text-black border-amber-600 shadow-xs'
                : 'bg-amber-50 text-amber-900 border-amber-400 hover:bg-amber-100'
              : sel
                ? 'bg-[var(--c-brand)] text-[var(--c-on-brand)] border-[var(--c-brand)] shadow-xs'
                : 'bg-[var(--c-surface)] text-[var(--c-text)] hover:bg-[var(--c-brand-soft)] border-[var(--c-line)] hover:border-[var(--c-line-strong)]',
          )}
        >
          {t.attention && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
          <span>{t.label}</span>
          <span
            className={cn(
              'text-[10px] min-w-[17px] h-[17px] px-1 rounded-badge flex items-center justify-center font-bold',
              sel
                ? cn('bg-[var(--c-surface)]/25', t.attention ? 'text-black' : 'text-[var(--c-on-brand)]')
                : t.attention && t.count > 0
                  ? 'bg-amber-500 text-black'
                  : t.count > 0
                    ? 'bg-[var(--c-brand-soft)] text-[var(--c-brand)] border border-[var(--c-brand)]/30'
                    : 'bg-[var(--c-brand-soft)] text-[var(--c-text-2)]',
            )}
          >
            {t.count}
          </span>
        </button>
      );
    })}
  </div>
);
