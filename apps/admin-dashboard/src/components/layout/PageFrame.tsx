import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from 'cn';

/** After the entrance (`--motion-page`), blocks that appear in the page fade in by themselves. */
const SETTLED_AFTER = 250;

/**
 * The open page inside the app shell; the shell gives it a `key` for each page. The page enters as one
 * piece: its blocks fade alone only once it is settled (`data-settled`, index.css), or every text would
 * be drawn at many opacities on each move and look redrawn. `still`: a tab of the same page, which
 * swaps in place without an entrance.
 */
export function PageFrame({ still = false, children }: { still?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [enters] = useState(!still);
  useEffect(() => {
    const t = window.setTimeout(() => ref.current?.setAttribute('data-settled', ''), SETTLED_AFTER);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <div ref={ref} data-page-frame="" className={cn('flex-1 px-1.5 sm:px-2 py-3 space-y-3', enters && 'motion-page')}>
      {children}
    </div>
  );
}
