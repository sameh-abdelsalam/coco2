import React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from 'cn';


/**
 * Building blocks shared by the newer list pages (returns, damaged goods, collections)
 * so they keep the exact look of the orders page without copying its markup.
 */

export * from './filters-card';
export * from './status-tabs';
export * from './table-pagination';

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
