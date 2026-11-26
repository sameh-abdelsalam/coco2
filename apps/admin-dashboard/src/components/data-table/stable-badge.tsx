import { cn } from 'cn';

/**
 * Status text whose width never changes when its label changes: every possible label is
 * stacked invisibly in the same grid cell, so the widest one reserves the space.
 */
export function StableBadge({ label, labels, colorClass }: { label: string; labels: readonly string[]; colorClass?: string }) {
  return (
    <span className={cn('inline-grid max-w-[7.5rem] text-xs font-bold text-center leading-tight', colorClass ?? 'text-[#17212F]')}>
      {labels.map((l) => (
        <span key={l} aria-hidden="true" className="invisible [grid-area:1/1] whitespace-normal">{l}</span>
      ))}
      <span className="stable-label [grid-area:1/1] whitespace-normal self-center">{label}</span>
    </span>
  );
}

/** Turns a status solid background class (bg-X) into the matching text color class (text-X). */
export const textColorOf = (solid?: string) => solid?.replace(/^bg-/, 'text-');
