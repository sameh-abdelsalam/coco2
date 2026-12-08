// The platform actions a template marks with data-koko-* (templates carry no scripts; owner rule):
// add to cart, buy now, quick view, carousel, tabs and countdown. Used by the themed home and the
// landing pages, so every designed page behaves the same.

import { useEffect, type RefObject } from 'react';
import { addToCart } from '../services/cartService';
import { useToast } from '../context/ToastContext';

interface Handlers {
  onSelectProduct: (id: string) => void;
  onOpenCart: () => void;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Wires every data-koko-* element under root; deps re-run it when the HTML changes. */
export function useThemeActions(root: RefObject<HTMLElement | null>, deps: unknown, { onSelectProduct, onOpenCart }: Handlers) {
  const { showToast } = useToast();

  useEffect(() => {
    const el: HTMLElement | null = root.current;
    if (!el) return;

    const onClick = async (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const tab = target.closest<HTMLElement>('[data-koko-tabs] [data-koko-tab]');
      if (tab) {
        e.preventDefault();
        const box = tab.closest<HTMLElement>('[data-koko-tabs]')!;
        const name = tab.getAttribute('data-koko-tab');
        box.querySelectorAll<HTMLElement>('[data-koko-tab]').forEach((t) => t.toggleAttribute('data-active', t === tab));
        box.querySelectorAll<HTMLElement>('[data-koko-panel]').forEach((p) => (p.hidden = p.getAttribute('data-koko-panel') !== name));
        return;
      }
      const btn = target.closest<HTMLElement>('[data-koko-add-to-cart],[data-koko-buy-now],[data-koko-quick-view]');
      if (!btn) return;
      e.preventDefault();
      const quick = btn.getAttribute('data-koko-quick-view');
      if (quick) return onSelectProduct(quick);
      const id = btn.getAttribute('data-koko-add-to-cart') || btn.getAttribute('data-koko-buy-now') || '';
      const variant = btn.getAttribute('data-koko-variant') || '';
      if (!variant) return onSelectProduct(id);
      // Same answers as the built-in cards' cart button (useQuickAdd): a refused or failed add is said.
      try {
        const problem = await addToCart(id, variant, 1);
        if (problem) showToast(problem, 'warning');
        else if (btn.hasAttribute('data-koko-buy-now')) onOpenCart();
        else showToast('تم إضافة المنتج للسلة بنجاح', 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'تعذر إضافة المنتج للسلة', 'error');
      }
    };
    el.addEventListener('click', onClick);

    // Tabs: the first tab of each box starts open.
    el.querySelectorAll<HTMLElement>('[data-koko-tabs]').forEach((box) => {
      const first = box.querySelector<HTMLElement>('[data-koko-tab]');
      const name = first?.getAttribute('data-koko-tab');
      first?.setAttribute('data-active', '');
      box.querySelectorAll<HTMLElement>('[data-koko-panel]').forEach((p) => (p.hidden = p.getAttribute('data-koko-panel') !== name));
    });

    // Carousel: the element's children slide every 4 seconds (paused while touched or hovered).
    const timers: number[] = [];
    el.querySelectorAll<HTMLElement>('[data-koko-carousel]').forEach((box) => {
      box.style.overflowX = 'auto';
      box.style.scrollSnapType = 'x mandatory';
      let paused = false;
      box.addEventListener('pointerenter', () => (paused = true));
      box.addEventListener('pointerleave', () => (paused = false));
      timers.push(
        window.setInterval(() => {
          if (paused || box.scrollWidth <= box.clientWidth) return;
          const atEnd = Math.abs(box.scrollLeft) + box.clientWidth >= box.scrollWidth - 2;
          box.scrollBy({ left: atEnd ? -box.scrollWidth : getComputedStyle(box).direction === 'rtl' ? -box.clientWidth : box.clientWidth, behavior: 'smooth' });
        }, 4000),
      );
    });

    // Countdown: days, hours, minutes and seconds left (English digits), "0" parts when it ended.
    const counters = Array.from(el.querySelectorAll<HTMLElement>('[data-koko-countdown]'));
    const tick = () =>
      counters.forEach((c) => {
        const end = Date.parse(c.getAttribute('data-koko-countdown') || '');
        if (Number.isNaN(end)) return;
        const left = Math.max(0, Math.floor((end - Date.now()) / 1000));
        const d = Math.floor(left / 86400),
          h = Math.floor((left % 86400) / 3600),
          m = Math.floor((left % 3600) / 60),
          s = left % 60;
        c.textContent = d > 0 ? `${d} يوم ${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(h)}:${pad(m)}:${pad(s)}`;
        c.toggleAttribute('data-ended', left === 0);
      });
    if (counters.length) {
      tick();
      timers.push(window.setInterval(tick, 1000));
    }

    return () => {
      el.removeEventListener('click', onClick);
      timers.forEach((t) => window.clearInterval(t));
    };
  }, [root, deps, onSelectProduct, onOpenCart, showToast]);
}
