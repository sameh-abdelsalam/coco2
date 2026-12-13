import { useEffect, useRef, useState } from 'react';

/* Phones (owner, 2026-12-13): a .phone-row is a deck, not a sliding strip. One card in the center, the cards before and
   after it smaller behind it on each side; a swipe swaps the center card for the next one, looping. Placed right after
   the row; it gives every card data-pos (-1, 0, 1, or hidden; index.css) and draws the dots. From 40rem up the row is a
   normal grid and the marks change nothing. */
export function PhoneDeck() {
  const ref = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(0);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const row = ref.current?.previousElementSibling as HTMLElement | null;
    // Always on, not only when the page opened narrow: a window made narrow later must not show the cards piled up.
    if (!row) return;
    const n = row.children.length;
    setCount(n);
    let startX = 0;
    let startY = 0;
    const down = (e: PointerEvent) => {
      startX = e.clientX;
      startY = e.clientY;
    };
    const up = (e: PointerEvent) => {
      const dx = e.clientX - startX;
      if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(e.clientY - startY)) return;
      // In Arabic the next card comes from the left, so a swipe to the right moves forward.
      const forward = getComputedStyle(row).direction === 'rtl' ? dx > 0 : dx < 0;
      setActive((a) => (a + (forward ? 1 : n - 1)) % n);
    };
    row.addEventListener('pointerdown', down);
    row.addEventListener('pointerup', up);
    return () => {
      row.removeEventListener('pointerdown', down);
      row.removeEventListener('pointerup', up);
    };
  }, []);

  useEffect(() => {
    const row = ref.current?.previousElementSibling;
    if (!row || !count) return;
    Array.from(row.children).forEach((card, i) => {
      let pos = (i - active + count) % count;
      if (pos > count / 2) pos -= count;
      (card as HTMLElement).dataset.pos = Math.abs(pos) <= 1 ? String(pos) : 'hidden';
      (card as HTMLElement).dataset.inview = String(pos === 0);
    });
    void (row as HTMLElement).offsetWidth; // the first places are drawn before swaps start animating
    (row as HTMLElement).dataset.ready = '';
  }, [active, count]);

  return (
    <div ref={ref} className="sm:hidden mt-4 flex justify-center gap-1.5">
      {Array.from({ length: count }, (_, i) => (
        <button
          key={i}
          type="button"
          aria-label={String(i + 1)}
          onClick={() => setActive(i)}
          className={`h-1.5 transition-[width,background-color] duration-300 ${i === active ? 'w-5 bg-brand' : 'w-1.5 bg-white/25'}`}
        />
      ))}
    </div>
  );
}
