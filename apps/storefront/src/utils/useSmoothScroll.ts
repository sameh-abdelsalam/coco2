import { useEffect, useRef } from 'react';

/**
 * Global helper to instantly force scroll window to top (0,0) across all devices and browsers,
 * and cancel any active desktop smooth-scroll momentum loops.
 */
export function forceScrollToTop(y: number = 0) {
  if (typeof window === 'undefined') return;

  try {
    window.scrollTo({ top: y, left: 0, behavior: 'instant' as ScrollBehavior });
  } catch (e) {
    window.scrollTo(0, y);
  }
  document.documentElement.scrollTop = y;
  document.body.scrollTop = y;

  // Dispatch custom event to sync useDesktopSmoothScroll internal ref counters
  window.dispatchEvent(new CustomEvent('egy_force_scroll_top', { detail: { y } }));
}

/**
 * useDesktopSmoothScroll
 *
 * Implements buttery-smooth scroll on desktop (≥1024px, no touch) only.
 */
export function useDesktopSmoothScroll() {
  const currentY = useRef(0);
  const targetY = useRef(0);
  const rafId = useRef<number | null>(null);
  const isRunning = useRef(false);

  useEffect(() => {
    // Only activate on real desktop pointer devices, not touch
    const isDesktop = window.matchMedia('(min-width: 1024px)').matches;
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    // A visitor who asked their system for reduced motion gets the browser's own scrolling.
    if (!isDesktop || isTouch || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    // Sync starting position
    currentY.current = window.scrollY;
    targetY.current = window.scrollY;

    const maxScroll = () => Math.max(0, document.body.scrollHeight - window.innerHeight);
    const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

    // The smooth scroll loop — runs until current ≈ target
    const loop = () => {
      const dist = targetY.current - currentY.current;

      if (Math.abs(dist) < 0.3) {
        // Snap to exact target and stop
        currentY.current = targetY.current;
        window.scrollTo(0, currentY.current);
        isRunning.current = false;
        rafId.current = null;
        return;
      }

      currentY.current = lerp(currentY.current, targetY.current, 0.1);
      window.scrollTo(0, currentY.current);
      rafId.current = requestAnimationFrame(loop);
    };

    const startLoop = () => {
      if (isRunning.current) return;
      isRunning.current = true;
      rafId.current = requestAnimationFrame(loop);
    };

    const resetScrollPos = (targetPos: number = 0) => {
      if (rafId.current !== null) {
        cancelAnimationFrame(rafId.current);
        rafId.current = null;
      }
      isRunning.current = false;
      currentY.current = targetPos;
      targetY.current = targetPos;
      window.scrollTo(0, targetPos);
      document.documentElement.scrollTop = targetPos;
      document.body.scrollTop = targetPos;
    };

    // Listen to custom force scroll top event
    const handleForceTop = (e: Event) => {
      const targetPos = (e as CustomEvent<{ y?: number }>).detail?.y;
      resetScrollPos(targetPos !== undefined ? targetPos : 0);
    };

    // Wheel handler — intercept and redirect to smooth loop
    const onWheel = (e: WheelEvent) => {
      // Ctrl + wheel is the browser's zoom; it must keep working on desktop, where it is the
      // pointer's only zoom gesture.
      if (e.ctrlKey) return;
      // A wheel over a scrollable box (the governorate list, a modal) scrolls that box,
      // never the page behind it.
      let el = e.target as HTMLElement | null;
      while (el && el !== document.body) {
        if (el.scrollHeight > el.clientHeight && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) return;
        el = el.parentElement;
      }
      e.preventDefault();

      let delta = e.deltaY;

      // Normalize deltaMode (LINE vs PIXEL vs PAGE)
      if (e.deltaMode === 1) delta *= 40; // LINE
      if (e.deltaMode === 2) delta *= 800; // PAGE

      targetY.current = clamp(targetY.current + delta, 0, maxScroll());
      startLoop();
    };

    // Keyboard scroll handler
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const max = maxScroll();
      const lineH = 100;
      const pageH = window.innerHeight * 0.9;

      let newTarget: number | null = null;

      switch (e.key) {
        case 'ArrowDown':
          newTarget = targetY.current + lineH;
          break;
        case 'ArrowUp':
          newTarget = targetY.current - lineH;
          break;
        case 'PageDown':
          newTarget = targetY.current + pageH;
          break;
        case 'PageUp':
          newTarget = targetY.current - pageH;
          break;
        case 'End':
          newTarget = max;
          break;
        case 'Home':
          newTarget = 0;
          break;
        case ' ':
          // Space stays with the browser when it activates the focused control instead of
          // scrolling (a button, a link, a details summary).
          if (tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY') return;
          newTarget = e.shiftKey ? targetY.current - pageH : targetY.current + pageH;
          break;
      }

      if (newTarget !== null) {
        e.preventDefault();
        targetY.current = clamp(newTarget, 0, max);
        startLoop();
      }
    };

    const onScroll = () => {
      if (!isRunning.current) {
        currentY.current = window.scrollY;
        targetY.current = window.scrollY;
      }
    };

    window.addEventListener('egy_force_scroll_top', handleForceTop);
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      window.removeEventListener('egy_force_scroll_top', handleForceTop);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll);
      if (rafId.current !== null) cancelAnimationFrame(rafId.current);
      isRunning.current = false;
    };
  }, []);
}
