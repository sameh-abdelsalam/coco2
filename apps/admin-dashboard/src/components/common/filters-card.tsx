import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Filter, RotateCcw, type LucideIcon } from 'lucide-react';
import { cn } from 'cn';
import { Collapse } from '@/components/ui/collapse';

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

  return (
    <div ref={ref} className="bg-white rounded-surface p-3 sm:p-3.5 border border-[#D4D4D4] shadow-xs space-y-2.5">
      <div className="flex items-center justify-between pb-2 border-b border-[#D4D4D4]">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-icon bg-[#000000] text-[#1ED760] flex items-center justify-center">
            <Filter className="w-3.5 h-3.5" />
          </div>
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-[#000000] leading-tight">{title}</h3>
            <p className="text-[10px] sm:text-[11px] text-[#000000]">{hint}</p>
          </div>
        </div>
        {hasActive && (
          <button
            type="button"
            onClick={onReset}
            className="text-xs text-[#000000] hover:text-[#000000] hover:bg-[#F2F2F2] px-2.5 py-1 rounded-control border border-[#000000] transition flex items-center gap-1 font-bold cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>إعادة ضبط</span>
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-1.5">
        {filters.map((f) => {
          const Icon = f.icon;
          const isOpen = open === f.id;
          return (
            <button
              key={f.id}
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpen(isOpen ? null : f.id)}
              className={cn(
                'p-2 rounded-control border text-xs font-bold transition flex items-center justify-between gap-1.5 cursor-pointer text-right',
                f.className,
                isOpen ? 'bg-[#F2F2F2] border-[#1ED760] text-[#000000] shadow-xs' : 'bg-white hover:bg-[#F2F2F2] border-[#D4D4D4] text-[#000000]',
              )}
            >
              <div className="flex items-center gap-1.5 truncate">
                <Icon className="w-3.5 h-3.5 text-[#000000] shrink-0" />
                <span className="truncate">
                  {f.label}: <span className="font-normal text-[11px] text-[#000000]">{f.valueLabel ?? f.options.find((o) => o.id === f.value)?.label ?? 'الكل'}</span>
                </span>
              </div>
              <ChevronDown className={cn('w-3.5 h-3.5 transition-transform shrink-0', isOpen && 'rotate-180 text-[#000000]')} />
            </button>
          );
        })}
      </div>
      <Collapse open={!!current} innerClassName="pt-2.5">
        {current && (
          <div className="p-2.5 rounded-container bg-[#F2F2F2] border border-[#D4D4D4] flex flex-wrap items-center gap-1.5">
            {current.renderPanel ? (
              current.renderPanel()
            ) : (
              <>
                <span className="text-[11px] font-bold text-[#000000] ml-1">{current.panelLabel ?? current.label}:</span>
                {current.options.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => current.onChange(o.id)}
                    className={cn(
                      'px-3 py-1 text-xs font-bold rounded-control transition cursor-pointer',
                      current.value === o.id
                        ? 'bg-[#1DB954] text-[#000000] border border-[#1DB954] shadow-xs'
                        : 'bg-white text-[#000000] hover:bg-white/80 border border-[#D4D4D4]',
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
    </div>
  );
};
