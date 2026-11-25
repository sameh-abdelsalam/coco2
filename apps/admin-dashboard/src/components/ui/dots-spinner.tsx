import { cn } from '@/lib/utils';

const DOTS = 8;

/**
 * The one loading indicator for every button: eight dots on a circle that light up in turn.
 * Uses the current text color, so it fits any button; size it with `className` (default 16px).
 */
export function DotsSpinner({ className }: { className?: string }) {
  return (
    <span role="status" aria-label="جارٍ التحميل" className={cn('relative inline-block size-4 shrink-0', className)}>
      {Array.from({ length: DOTS }, (_, i) => (
        <span
          key={i}
          className="absolute inset-0"
          style={{ transform: `rotate(${(360 / DOTS) * i}deg)` }}
        >
          <span
            className="motion-dot absolute left-1/2 top-0 size-[22%] -translate-x-1/2 rounded-full bg-current"
            style={{ animationDelay: `${(800 / DOTS) * i - 800}ms` }}
          />
        </span>
      ))}
    </span>
  );
}
