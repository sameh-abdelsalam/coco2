import React from 'react';
import { cn } from 'cn';
import { observeSize } from '@/lib/observe-size';

/**
 * A block whose height follows its content smoothly (owner, 2026-12-03: no jumps): when a card
 * swaps its loading dots for a long list, or a message appears inside it, the card grows or shrinks
 * over the accordion duration instead of at once. The first height is taken as is (no animation on
 * mount). While it moves, the content is clipped; once it stops, nothing is clipped (focus rings,
 * shadows). Reduced motion: no animation.
 */
export function SmoothHeight({ className, children }: { className?: string; children: React.ReactNode }) {
  const outer = React.useRef<HTMLDivElement>(null);
  const inner = React.useRef<HTMLDivElement>(null);

  React.useLayoutEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i || typeof ResizeObserver === 'undefined') return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // The content's own height, not the block's: a card stretched to its row's height grows when its
    // neighbour grows. Following that made cards side by side move each other without end, and the
    // page shook at its end (owner 2026-12-10). offsetTop ignores the rows' rising entrance.
    const natural = () => {
      const k = i.lastElementChild as HTMLElement | null;
      if (!k) return i.offsetHeight;
      const pad = parseFloat(getComputedStyle(i).paddingBottom) || 0;
      const margin = parseFloat(getComputedStyle(k).marginBottom) || 0;
      const top = k.offsetParent === i ? k.offsetTop : k.offsetTop - i.offsetTop;
      return top + k.offsetHeight + margin + pad;
    };
    let last = natural();
    let done: number | undefined;
    const stop = observeSize(i, () => {
      const next = natural();
      if (next === last || reduce) {
        last = next;
        return;
      }
      window.clearTimeout(done);
      o.style.height = `${last}px`;
      o.style.overflow = 'hidden';
      // Read once so the browser takes the old height before moving to the new one.
      void o.offsetHeight;
      o.style.transition = 'height var(--motion-accordion-in) var(--ease-motion-out)';
      o.style.height = `${next}px`;
      last = next;
      done = window.setTimeout(() => {
        o.style.height = '';
        o.style.overflow = '';
        o.style.transition = '';
      }, 200);
    });
    return () => {
      stop();
      window.clearTimeout(done);
    };
  }, []);

  return (
    // flex + grow: in a card stretched to its row (equal-height cards), the body fills the card, so a
    // bottom row (`justify-end` / `mt-auto`) lines up across cards; inert in a normal block card.
    <div ref={outer} className="flex flex-col grow">
      <div ref={inner} className={cn('grow', className)}>
        {children}
      </div>
    </div>
  );
}
