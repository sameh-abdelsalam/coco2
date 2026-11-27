import { ChevronDown } from 'lucide-react';
import { cn } from 'cn';

/**
 * Status text whose width never changes when its label changes: every possible label is
 * stacked invisibly in the same grid cell, so the widest one reserves the space.
 *
 * In an accordion cell pass `chevron` (with `open`): the arrow is drawn right after the label,
 * inside the reserved space, so text and arrow stay together and centered under the column
 * title (owner, 2026-11-26); the cell's own arrow is then hidden (`AccordionCell chevronInside`).
 */
export function StableBadge({
  label,
  labels,
  colorClass,
  chevron = false,
  open = false,
}: {
  label: string;
  labels: readonly string[];
  colorClass?: string;
  chevron?: boolean;
  open?: boolean;
}) {
  const arrow = (visible: boolean) =>
    chevron && (
      <ChevronDown
        aria-hidden="true"
        className={cn(
          'w-3.5 h-3.5 shrink-0 transition-transform duration-200',
          visible ? (open ? 'rotate-180 text-[#00A844]' : 'text-[#526174]') : 'invisible',
        )}
      />
    );
  return (
    <span className={cn('inline-grid max-w-[9rem] text-xs font-bold text-center leading-tight', colorClass ?? 'text-[#17212F]')}>
      {labels.map((l) => (
        <span key={l} aria-hidden="true" className="invisible [grid-area:1/1] inline-flex items-center justify-center gap-1 whitespace-normal">
          {l}
          {arrow(false)}
        </span>
      ))}
      <span className="[grid-area:1/1] inline-flex items-center justify-center gap-1 whitespace-normal self-center">
        {label}
        {arrow(true)}
      </span>
    </span>
  );
}

/** Turns a status solid background class (bg-X) into the matching text color class (text-X). */
export const textColorOf = (solid?: string) => solid?.replace(/^bg-/, 'text-');
