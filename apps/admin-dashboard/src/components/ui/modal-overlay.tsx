import * as React from 'react';
import { createPortal } from 'react-dom';

let lockCount = 0;

/** Locks page scrolling while at least one floating window is open. */
function useScrollLock() {
  React.useEffect(() => {
    lockCount += 1;
    const html = document.documentElement;
    if (lockCount === 1) {
      html.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
    }
    return () => {
      lockCount -= 1;
      if (lockCount === 0) {
        html.style.overflow = '';
        document.body.style.overflow = '';
      }
    };
  }, []);
}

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
  return createPortal(children, document.body);
}
