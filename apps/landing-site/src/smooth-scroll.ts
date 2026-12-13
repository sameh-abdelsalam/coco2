// Smooth mouse-wheel scrolling (owner, 2026-12-13, the same feel as Lenis on his other site); touch keeps the phone's own scroll.
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

export function startSmoothScroll() {
  const lenis = new Lenis({ duration: 1.0, easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)), smoothWheel: true, syncTouch: false });
  const frame = (time: number) => {
    lenis.raf(time);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
