import * as React from 'react';
import { createPortal } from 'react-dom';

let lockCount = 0;
let savedOverflow: { html: string; body: string } | null = null;

/** Locks page scrolling and makes the page behind inert while a floating window is open. */
function useScrollLock() {
  React.useEffect(() => {
    lockCount += 1;
    const html = document.documentElement;
    if (lockCount === 1) {
      savedOverflow = { html: html.style.overflow, body: document.body.style.overflow };
      html.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
      document.getElementById('root')?.setAttribute('inert', '');
    }
    return () => {
      lockCount -= 1;
      if (lockCount === 0) {
        html.style.overflow = savedOverflow?.html ?? '';
        document.body.style.overflow = savedOverflow?.body ?? '';
        savedOverflow = null;
        document.getElementById('root')?.removeAttribute('inert');
      }
    };
  }, []);
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Open floating windows, the last one on top; each holds its latest Escape handler (if any). */
const stack: { current: (() => void) | undefined }[] = [];

function onEscapeKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || e.defaultPrevented) return;
  // Escape inside an open menu or list closes that list, not the window.
  if ((e.target as Element | null)?.closest?.("[data-radix-popper-content-wrapper], [role='listbox']")) return;
  const top = stack[stack.length - 1]?.current;
  if (!top) return;
  // Only the window on top closes; windows below it (and their own listeners) are left alone.
  e.preventDefault();
  e.stopPropagation();
  top();
}

/** Escape closes the top window only, when that window passed `onClose`. */
function useEscapeStack(onClose: (() => void) | undefined) {
  const entry = React.useRef<{ current: (() => void) | undefined }>({ current: onClose });
  entry.current.current = onClose;
  React.useEffect(() => {
    const item = entry.current;
    stack.push(item);
    if (stack.length === 1) document.addEventListener('keydown', onEscapeKey);
    return () => {
      stack.splice(stack.indexOf(item), 1);
      if (stack.length === 0) document.removeEventListener('keydown', onEscapeKey);
    };
  }, []);
}

/**
 * Shared wrapper for every floating window (modal, dialog, confirm).
 * Renders into document.body so it is centered on the whole viewport and its
 * blur covers the entire screen (page-transition transforms can't trap it),
 * and blocks scrolling of the page behind it while open.
 * `onClose`, when given, runs on Escape while this window is the top one.
 *
 * Mount it only while the window is shown.
 */
export function ModalOverlay({ children, onClose }: { children: React.ReactNode; onClose?: () => void }) {
  useScrollLock();
  useEscapeStack(onClose);
  const box = React.useRef<HTMLDivElement>(null);
  // Focus moves into the window when it opens and back to where it was when it closes;
  // Tab then cycles inside the window instead of reaching the page behind it.
  React.useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = box.current;
    if (el && !el.contains(document.activeElement)) {
      const first = el.querySelector<HTMLElement>('[autofocus], ' + FOCUSABLE) ?? el.querySelector<HTMLElement>('[role="dialog"]');
      first?.focus();
    }
    return () => {
      if (before?.isConnected) before.focus();
    };
  }, []);
  const trapTab = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab' || !box.current) return;
    const items = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
  return createPortal(
    <div ref={box} className="contents" onKeyDown={trapTab}>
      {children}
    </div>,
    document.body,
  );
}
