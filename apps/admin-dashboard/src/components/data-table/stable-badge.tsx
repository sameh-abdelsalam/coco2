import { ChevronDown } from 'lucide-react';
import { cn } from 'cn';

/**
 * Status text whose width never changes when its label changes: every possible label is
 * stacked invisibly in the same grid cell, so the widest one reserves the space.
 *
 * In an accordion cell pass `chevron` (with `open`): the arrow is drawn right after the label,
 * inside the reserved space, so text and arrow stay together and centered under the column
 * title (owner, 2026-11-26); the cell's own arrow is then hidden (`AccordionCell chevronInside`).
 *
 * Long labels wrap to two lines, so the reserved width stays narrow (owner, 2026-11-28).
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
        className={cn('motion-micro w-3.5 h-3.5 shrink-0', visible ? (open ? 'rotate-180 text-[var(--c-brand)]' : 'text-[var(--c-text-2)]') : 'invisible')}
      />
    );
  return (
    <span className={cn('inline-grid text-center leading-tight max-w-[9rem] text-xs font-bold', colorClass ?? 'text-[var(--c-text)]')}>
      {[...new Set([...labels, label])].map((l, i) => (
        <span key={`${l}-${i}`} aria-hidden="true" className="invisible max-md:hidden [grid-area:1/1] inline-flex items-center justify-center gap-1 whitespace-normal">
          {l}
          {arrow(false)}
        </span>
      ))}
      <span className="[grid-area:1/1] inline-flex items-center justify-center gap-1 self-center whitespace-normal">
        {label}
        {arrow(true)}
      </span>
    </span>
  );
}

/** Turns a status solid background class (bg-X) into the matching text color class (text-X). */
export const textColorOf = (solid?: string) => solid?.replace(/^bg-/, 'text-');
