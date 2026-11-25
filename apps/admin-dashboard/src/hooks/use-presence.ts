import { useEffect, useRef, useState } from 'react';

/** Must match --motion-overlay-out in index.css. */
const EXIT_MS = 140;

/**
 * Keeps a non-Radix overlay mounted long enough to play its exit animation.
 * Pass a boolean or a value (null/undefined/false = closed). Returns the last
 * open value so content stays rendered while it fades out, plus a data-state
 * for the motion-backdrop / motion-dialog classes.
 */
export function usePresence<T>(value: T) {
  const open = value !== null && value !== undefined && value !== false;
  const last = useRef(value);
  if (open) last.current = value;
  const [mounted, setMounted] = useState(open);

  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    const t = window.setTimeout(() => setMounted(false), EXIT_MS);
    return () => window.clearTimeout(t);
  }, [open]);

  return {
    mounted: open || mounted,
    state: (open ? 'open' : 'closed') as 'open' | 'closed',
    value: (open ? value : last.current) as NonNullable<T>,
  };
}
