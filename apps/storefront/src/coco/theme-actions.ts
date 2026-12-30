// The platform actions a template marks with data-coco-* (templates carry no scripts; owner rule):
// add to cart, buy now, quick view, carousel, tabs, countdown, the cart count, the search box and the newsletter. Used by the themed home and the
// landing pages, so every designed page behaves the same.

import { useEffect, useRef, type RefObject } from 'react';
import { addToCart, useCart } from '../services/cartService';
import { useToast } from '../context/ToastContext';
import { coco, CocoError } from './client';
import { appPath } from './paths';
import { normalizeEgyptianPhone } from '../utils/validation';

interface Handlers {
  onSelectProduct: (id: string) => void;
  onOpenCart: () => void;
  /** Opens a store address inside the app (full theme); without it the browser goes there. */
  onNavigate?: (path: string) => void;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Wires every data-coco-* element under root; deps re-run it when the HTML changes. */
export function useThemeActions(root: RefObject<HTMLElement | null>, deps: unknown, handlers: Handlers) {
  // The app makes these anew at every draw: read when used, so a redraw never resets the open tabs.
  const latest = useRef(handlers);
  latest.current = handlers;
  const { showToast } = useToast();
  const pieces = (useCart()?.items ?? []).reduce((sum, line) => sum + line.quantity, 0);

  // The cart's piece count, where the theme placed it.
  useEffect(() => {
    root.current?.querySelectorAll<HTMLElement>('[data-coco-cart-count]').forEach((n) => {
      n.textContent = String(pieces);
      n.toggleAttribute('data-empty', pieces === 0);
    });
  }, [root, deps, pieces]);

  useEffect(() => {
    const el: HTMLElement | null = root.current;
    if (!el) return;

    const onClick = async (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const tab = target.closest<HTMLElement>('[data-coco-tabs] [data-coco-tab]');
      if (tab) {
        e.preventDefault();
        const box = tab.closest<HTMLElement>('[data-coco-tabs]')!;
        const name = tab.getAttribute('data-coco-tab');
        box.querySelectorAll<HTMLElement>('[data-coco-tab]').forEach((t) => t.toggleAttribute('data-active', t === tab));
        box.querySelectorAll<HTMLElement>('[data-coco-panel]').forEach((p) => (p.hidden = p.getAttribute('data-coco-panel') !== name));
        return;
      }
      const btn = target.closest<HTMLElement>('[data-coco-add-to-cart],[data-coco-buy-now],[data-coco-quick-view]');
      if (!btn) return;
      e.preventDefault();
      const quick = btn.getAttribute('data-coco-quick-view');
      if (quick) return latest.current.onSelectProduct(quick);
      const id = btn.getAttribute('data-coco-add-to-cart') || btn.getAttribute('data-coco-buy-now') || '';
      const variant = btn.getAttribute('data-coco-variant') || '';
      if (!variant) return latest.current.onSelectProduct(id);
      // Same answers as the built-in cards' cart button (useQuickAdd): a refused or failed add is said.
      // A double tap adds once: the element is marked while its add is in flight.
      if (btn.dataset.cocoAdding) return;
      btn.dataset.cocoAdding = '1';
      try {
        const problem = await addToCart(id, variant, 1);
        if (problem) showToast(problem, 'warning');
        // Also with a problem: the cart is where the customer lowers the quantity.
        if (btn.hasAttribute('data-coco-buy-now')) latest.current.onOpenCart();
        else if (!problem) showToast('تم إضافة المنتج للسلة بنجاح', 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'تعذر إضافة المنتج للسلة', 'error');
      } finally {
        delete btn.dataset.cocoAdding;
      }
    };
    el.addEventListener('click', onClick);

    // Search box: templates may not hold forms, so the platform puts the field in the element;
    // Enter opens /search?q=. The placeholder comes from data-placeholder.
    el.querySelectorAll<HTMLElement>('[data-coco-search]').forEach((box) => {
      if (box.querySelector('input')) return;
      const input = document.createElement('input');
      input.type = 'search';
      input.enterKeyHint = 'search';
      input.placeholder = box.getAttribute('data-placeholder') || 'ابحث عن منتج';
      input.setAttribute('aria-label', input.placeholder);
      input.value = new URLSearchParams(window.location.search).get('q') || '';
      input.addEventListener('keydown', (e) => {
        const q = input.value.trim();
        if (e.key !== 'Enter' || !q) return;
        e.preventDefault();
        const path = '/search?q=' + encodeURIComponent(q);
        const { onNavigate } = latest.current;
        if (onNavigate) onNavigate(path);
        else window.location.assign(appPath(path));
      });
      box.appendChild(input);
    });

    // Newsletter: the platform puts an email field (and a phone field with data-phone) and a button
    // in the element; data-placeholder, data-button and data-done-text set the words. When it
    // succeeds the element gets data-done, so a theme can hide the fields with CSS.
    el.querySelectorAll<HTMLElement>('[data-coco-newsletter]').forEach((box) => {
      if (box.querySelector('input')) return;
      const field = (type: string, label: string) => {
        const f = document.createElement('input');
        f.type = type;
        f.placeholder = label;
        f.setAttribute('aria-label', label);
        if (type === 'tel') f.inputMode = 'numeric';
        return f;
      };
      const email = field('email', box.getAttribute('data-placeholder') || 'بريدك الإلكتروني');
      const phone = box.hasAttribute('data-phone') ? field('tel', 'رقم الموبايل (اختياري)') : null;
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = box.getAttribute('data-button') || 'اشترك';
      const note = document.createElement('p');
      note.setAttribute('role', 'status');
      note.setAttribute('data-coco-part', 'newsletter-note');
      const send = async () => {
        if (button.disabled) return;
        button.disabled = true;
        note.textContent = '';
        try {
          await coco.post('/newsletter', { email: email.value.trim(), phone: phone?.value ? normalizeEgyptianPhone(phone.value) : '', source: window.location.pathname });
          box.setAttribute('data-done', '');
          note.textContent = box.getAttribute('data-done-text') || 'تم الاشتراك. شكرًا لك.';
        } catch (err) {
          const f = err instanceof CocoError ? err.fields : {};
          note.textContent = f.email || f.phone || (err instanceof Error ? err.message : 'تعذّر الاشتراك، حاول مرة أخرى.');
        } finally {
          button.disabled = false;
        }
      };
      button.addEventListener('click', () => void send());
      email.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          void send();
        }
      });
      box.append(...[email, phone, button, note].filter((n): n is HTMLInputElement | HTMLButtonElement | HTMLParagraphElement => n !== null));
    });

    // Tabs: the first tab of each box starts open.
    el.querySelectorAll<HTMLElement>('[data-coco-tabs]').forEach((box) => {
      const first = box.querySelector<HTMLElement>('[data-coco-tab]');
      const name = first?.getAttribute('data-coco-tab');
      first?.setAttribute('data-active', '');
      box.querySelectorAll<HTMLElement>('[data-coco-panel]').forEach((p) => (p.hidden = p.getAttribute('data-coco-panel') !== name));
    });

    // Carousel: the element's children slide every 4 seconds (paused while touched or hovered).
    const timers: number[] = [];
    el.querySelectorAll<HTMLElement>('[data-coco-carousel]').forEach((box) => {
      box.style.overflowX = 'auto';
      box.style.scrollSnapType = 'x mandatory';
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; // moved by hand only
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
    const counters = Array.from(el.querySelectorAll<HTMLElement>('[data-coco-countdown]'));
    const tick = () =>
      counters.forEach((c) => {
        const end = Date.parse(c.getAttribute('data-coco-countdown') || '');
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
  }, [root, deps, showToast]);
}
