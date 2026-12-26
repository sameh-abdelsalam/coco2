import React, { useEffect, useId, useRef, useState } from 'react';
import { Card } from '@/components/ui/card';
import { ChevronDown, Filter, RotateCcw, type LucideIcon } from 'lucide-react';
import { cn } from 'cn';
import { Collapse } from '@/components/ui/collapse';
import { useOpenInView } from '@/hooks/use-open-in-view';
import { useIsMobile } from '@/hooks/use-mobile';

export interface FilterDef {
  id: string;
  label: string;
  icon: LucideIcon;
  value: string;
  options: { id: string; label: string }[];
  onChange: (id: string) => void;
  /** Value that means "not filtered" (default 'all'); a filter at its default does not keep the card open. */
  defaultValue?: string;
  /** Text shown on the filter button instead of the selected option's label. */
  valueLabel?: string;
  /** Title at the start of the options panel (default: the filter label). */
  panelLabel?: string;
  /** Replaces the options panel content (for example presets plus a calendar). */
  renderPanel?: () => React.ReactNode;
  /** Extra classes for the filter button (for example a wider grid span). */
  className?: string;
}

/** Filters card with in-card option panels; closes on an outside click unless a filter is applied. */
export const FiltersCard: React.FC<{ title: string; hint: string; filters: FilterDef[]; hasActive: boolean; onReset: () => void }> = ({
  title,
  hint,
  filters,
  hasActive,
  onReset,
}) => {
  const [open, setOpen] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  // On a phone the filters fill the screen before the first record, so the card starts closed;
  // closed with a filter applied, its head still shows the reset button.
  const phone = useIsMobile();
  const [shown, setShown] = useState(false);
  const applied = filters.some((f) => f.value !== (f.defaultValue ?? 'all'));

  useEffect(() => {
    if (!open || applied) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t || ref.current?.contains(t) || t.closest('[data-radix-popper-content-wrapper], [role="dialog"]')) return;
      setOpen(null);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open, applied]);

  const current = filters.find((f) => f.id === open);
  const panelId = useId();
  const options = useRef<HTMLDivElement>(null);
  useOpenInView(!!current, options);

  return (
    <Card
      containerRef={ref}
      icon={Filter}
      title={title}
      description={phone ? undefined : hint}
      open={shown}
      onToggle={phone ? () => setShown(!shown) : undefined}
      bodyClassName="p-3 sm:p-3.5 space-y-2.5"
      aside={
        hasActive && (
          <button
            type="button"
            onClick={onReset}
            className="text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 px-2.5 py-1 rounded-control border border-rose-300 motion-micro flex items-center gap-1 font-bold cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>إعادة ضبط</span>
          </button>
        )
      }
    >
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-1.5">
        {filters.map((f) => {
          const Icon = f.icon;
          const isOpen = open === f.id;
          return (
            <button
              key={f.id}
              type="button"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => setOpen(isOpen ? null : f.id)}
              onKeyDown={(e) => e.key === 'Escape' && setOpen(null)}
              className={cn(
                'p-2 rounded-control border text-xs font-bold motion-micro flex items-center justify-between gap-1.5 cursor-pointer text-right',
                f.className,
                isOpen
                  ? 'bg-[var(--c-brand-soft)] border-[var(--c-brand)] text-[var(--c-brand)] shadow-xs'
                  : 'bg-[var(--c-surface)] hover:bg-[var(--c-brand-soft)] border-[var(--c-line)] text-[var(--c-text)]',
              )}
            >
              <span className="flex items-center gap-1.5 truncate">
                <Icon className="w-3.5 h-3.5 text-[var(--c-brand)] shrink-0" />
                <span className="truncate">
                  {f.label}: <span className="font-normal text-[11px] text-[var(--c-text-2)]">{f.valueLabel ?? f.options.find((o) => o.id === f.value)?.label ?? f.value}</span>
                </span>
              </span>
              <ChevronDown className={cn('w-3.5 h-3.5 motion-micro shrink-0', isOpen && 'rotate-180 text-[var(--c-brand)]')} />
            </button>
          );
        })}
      </div>
      <Collapse open={!!current} innerClassName="pt-2.5">
        {current && (
          <div ref={options} id={panelId} className="p-2.5 rounded-container bg-[var(--c-brand-soft)] border border-[var(--c-line)] flex flex-wrap items-center gap-1.5">
            {current.renderPanel ? (
              current.renderPanel()
            ) : (
              <>
                <span className="text-[11px] font-bold text-[var(--c-text-2)] ml-1">{current.panelLabel ?? current.label}:</span>
                {current.options.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    aria-pressed={current.value === o.id}
                    onClick={() => current.value !== o.id && current.onChange(o.id)}
                    className={cn(
                      'px-3 py-1 text-xs font-bold rounded-control motion-micro cursor-pointer',
                      current.value === o.id
                        ? 'bg-[var(--c-brand)] text-[var(--c-on-brand)] border border-[var(--c-brand)] shadow-xs'
                        : 'bg-[var(--c-surface)] text-[var(--c-text)] hover:bg-[var(--c-surface)]/80 border border-[var(--c-line)]',
                    )}
                  >
                    {o.label}
                  </button>
                ))}
              </>
            )}
          </div>
        )}
      </Collapse>
    </Card>
  );
};
