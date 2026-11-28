import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Filter, RotateCcw, type LucideIcon, AlertTriangle } from 'lucide-react';
import { cn } from 'cn';
import { Collapse } from '@/components/ui/collapse';
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';

/**
 * Building blocks shared by the newer list pages (returns, damaged goods, collections)
 * so they keep the exact look of the orders page without copying its markup.
 */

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
    <div ref={ref} className="bg-white rounded-surface p-3 sm:p-3.5 border border-[#C8C8C8] shadow-xs space-y-2.5">
      <div className="flex items-center justify-between pb-2 border-b border-[#C8C8C8]">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-icon bg-[#EAF7F0] text-[#0F9D58] flex items-center justify-center">
            <Filter className="w-3.5 h-3.5" />
          </div>
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-[#333333] leading-tight">{title}</h3>
            <p className="text-[10px] sm:text-[11px] text-[#555555]">{hint}</p>
          </div>
        </div>
        {hasActive && (
          <button
            onClick={onReset}
            className="text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 px-2.5 py-1 rounded-control border border-rose-300 transition flex items-center gap-1 font-bold cursor-pointer"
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
              onClick={() => setOpen(isOpen ? null : f.id)}
              className={cn(
                'p-2 rounded-control border text-xs font-bold transition flex items-center justify-between gap-1.5 cursor-pointer text-right',
                f.className,
                isOpen ? 'bg-[#EAF7F0] border-[#0F9D58] text-[#0B5E3B] shadow-xs' : 'bg-white hover:bg-[#EAF7F0] border-[#C8C8C8] text-[#333333]',
              )}
            >
              <div className="flex items-center gap-1.5 truncate">
                <Icon className="w-3.5 h-3.5 text-[#0F9D58] shrink-0" />
                <span className="truncate">
                  {f.label}:{' '}
                  <span className="font-normal text-[11px] text-[#555555]">
                    {f.valueLabel ?? f.options.find((o) => o.id === f.value)?.label ?? 'الكل'}
                  </span>
                </span>
              </div>
              <ChevronDown className={cn('w-3.5 h-3.5 transition-transform shrink-0', isOpen && 'rotate-180 text-[#0F9D58]')} />
            </button>
          );
        })}
      </div>
      <Collapse open={!!current} innerClassName="pt-2.5">
        {current && (
        <div className="p-2.5 rounded-container bg-[#EAF7F0] border border-[#C8C8C8] flex flex-wrap items-center gap-1.5">
          {current.renderPanel ? current.renderPanel() : <>
          <span className="text-[11px] font-bold text-[#555555] ml-1">{current.panelLabel ?? current.label}:</span>
          {current.options.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => current.onChange(o.id)}
              className={cn(
                'px-3 py-1 text-xs font-bold rounded-control transition cursor-pointer',
                current.value === o.id ? 'bg-[#0F9D58] text-white border border-[#0F9D58] shadow-xs' : 'bg-white text-[#333333] hover:bg-white/80 border border-[#C8C8C8]',
              )}
            >
              {o.label}
            </button>
          ))}
          </>}
        </div>
        )}
      </Collapse>
    </div>
  );
};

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
          onClick={() => onChange(t.id)}
          className={cn(
            'px-2.5 py-1 rounded-control text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs border',
            t.attention
              ? sel ? 'bg-amber-500 text-white border-amber-600 shadow-xs' : 'bg-amber-50 text-amber-900 border-amber-400 hover:bg-amber-100'
              : sel ? 'bg-[#0F9D58] text-white border-[#0F9D58] shadow-xs' : 'bg-white text-[#333333] hover:bg-[#EAF7F0] border-[#C8C8C8] hover:border-[#A8A8A8]',
          )}
        >
          {t.attention && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
          <span>{t.label}</span>
          <span
            className={cn(
              'text-[10px] min-w-[17px] h-[17px] px-1 rounded-badge flex items-center justify-center font-bold',
              sel ? 'bg-white/25 text-white' : t.attention && t.count > 0 ? 'bg-amber-500 text-white' : t.count > 0 ? 'bg-[#EAF7F0] text-[#0B5E3B] border border-[#0F9D58]/30' : 'bg-[#EAF7F0] text-[#555555]',
            )}
          >
            {t.count}
          </span>
        </button>
      );
    })}
  </div>
);

/** Table footer: "showing x of y" (plus an optional suffix) and page numbers. */
export const TablePagination: React.FC<{
  page: number;
  totalPages: number;
  onPage: (n: number) => void;
  shown: number;
  total: number;
  noun: string;
  suffix?: React.ReactNode;
  summaryClassName?: string;
}> = ({ page, totalPages, onPage, shown, total, noun, suffix, summaryClassName }) => (
  <div className="p-3.5 border-t border-[#A8A8A8] bg-[#EAF7F0] flex flex-col sm:flex-row items-center justify-between text-xs text-[#555555] gap-3">
    <span className={summaryClassName}>
      عرض {shown} من أصل {total} {noun}
      {suffix}
    </span>
    <Pagination className="mx-0 w-auto justify-center sm:justify-end">
      <PaginationContent>
        <PaginationItem>
          <PaginationPrevious
            href="#"
            onClick={(e) => {
              e.preventDefault();
              if (page > 1) onPage(page - 1);
            }}
            className={page === 1 ? 'pointer-events-none opacity-40 cursor-not-allowed' : ''}
          />
        </PaginationItem>
        {Array.from({ length: totalPages }, (_, i) => i + 1)
          .filter((n) => totalPages <= 5 || n === 1 || n === totalPages || Math.abs(n - page) <= 1)
          .map((n, i, arr) => (
            <React.Fragment key={n}>
              {i > 0 && n - arr[i - 1] > 1 && (
                <PaginationItem>
                  <PaginationEllipsis />
                </PaginationItem>
              )}
              <PaginationItem>
                <PaginationLink
                  href="#"
                  isActive={page === n}
                  onClick={(e) => {
                    e.preventDefault();
                    onPage(n);
                  }}
                >
                  {n}
                </PaginationLink>
              </PaginationItem>
            </React.Fragment>
          ))}
        <PaginationItem>
          <PaginationNext
            href="#"
            onClick={(e) => {
              e.preventDefault();
              if (page < totalPages) onPage(page + 1);
            }}
            className={page === totalPages ? 'pointer-events-none opacity-40 cursor-not-allowed' : ''}
          />
        </PaginationItem>
      </PaginationContent>
    </Pagination>
  </div>
);

/** Cell button that opens an accordion: text plus a rotating chevron. */
export const AccordionCell: React.FC<{
  open: boolean;
  onClick: () => void;
  title: string;
  children: React.ReactNode;
  /** id of the details row this cell opens. */
  controls?: string;
  /** Overrides the default spacing (for example a tighter padding). */
  className?: string;
  /** The arrow is drawn by the content (StableBadge chevron), so text and arrow stay centered together. */
  chevronInside?: boolean;
}> = ({ open, onClick, title, children, controls, className, chevronInside }) => (
  <button
    type="button"
    onClick={onClick}
    aria-expanded={open}
    aria-controls={controls}
    title={title}
    className={cn('motion-micro inline-flex items-center justify-center gap-1 px-1.5 py-0.5 rounded-control cursor-pointer', className)}
  >
    {children}
    {!chevronInside && (
      <ChevronDown className={cn('w-3.5 h-3.5 text-[#555555] shrink-0 transition-transform duration-200', open && 'rotate-180 text-[#0F9D58]')} />
    )}
  </button>
);

/** Row classes: selected, expanded (green with a line on the right), or hover. */
export const rowClass = (selected: boolean, expanded: boolean, selectedClass: string) =>
  cn(
    'transition-colors cursor-default',
    selected ? selectedClass : expanded ? 'bg-[#EAF7F0] [&>td:first-child]:shadow-[inset_-3px_0_0_#0F9D58]' : '',
  );

export const DETAILS_ROW = 'bg-[#F4FBF7] [&>td]:shadow-[inset_-3px_0_0_#0F9D58]';

/** Summary tile: label, a divider, then the figure. */
export const Stat: React.FC<{ label: string; value: React.ReactNode; sub?: string; tone?: string }> = ({ label, value, sub, tone }) => (
  <div className="rounded-container bg-[#F4FBF7] border border-[#C8C8C8] p-3 text-center">
    <span className="block text-[11px] text-[#555555] pb-1.5 mb-1.5 border-b border-[#0F9D58]/20">{label}</span>
    <span className={cn('block text-lg font-bold text-[#333333]', tone)}>{value}</span>
    {sub && <span className="block text-[11px] font-bold text-[#555555] mt-0.5">{sub}</span>}
  </div>
);
