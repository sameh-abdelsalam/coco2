import { useEffect, useRef, type RefObject } from 'react';

/** Just after --motion-accordion-in, when what closed above has closed too and the page stands still. */
const OPENED_MS = 200;
/** The sticky header (h-16) and a little air. */
const TOP = 76;

/**
 * What a press opens is shown from its start (owner, 2026-12-26): once it is open, the page moves so
 * its head sits under the header, unless all of it is on screen already. `ref` is what opened (or a
 * box around it) and `head` finds where it starts; open from the first draw moves nothing.
 */
export function useOpenInView<T extends HTMLElement>(open: boolean, ref: RefObject<T | null>, head: (el: T) => Element | null = (el) => el) {
  const was = useRef(open);
  useEffect(() => {
    const opened = open && !was.current;
    was.current = open;
    if (!opened) return;
    const t = window.setTimeout(() => {
      const el = ref.current;
      const start = el && head(el);
      if (!start) return;
      if (start.getBoundingClientRect().top >= TOP && el.getBoundingClientRect().bottom <= window.innerHeight) return;
      (start as HTMLElement).style.scrollMarginTop = `${TOP}px`;
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      start.scrollIntoView?.({ behavior: reduced ? 'auto' : 'smooth', block: 'start', inline: 'nearest' });
    }, OPENED_MS);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only opening moves the page
  }, [open]);
}
