import { useEffect, useRef } from 'react';

/** A row of tabs wider than the screen scrolls sideways: it opens with its chosen tab in sight. */
export function useActiveInSight<T extends HTMLElement>(active: string) {
  const row = useRef<T>(null);
  useEffect(() => {
    const el = row.current;
    const tab = el?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!el || !tab) return;
    const [r, t] = [el.getBoundingClientRect(), tab.getBoundingClientRect()];
    // Only the row moves, never the page.
    el.scrollLeft += (t.left + t.right - r.left - r.right) / 2;
  }, [active]);
  return row;
}
