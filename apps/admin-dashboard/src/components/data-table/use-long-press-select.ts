import { useEffect, type RefObject } from 'react';

/** Under Android's own long press (500 ms), which would open its menu. */
const HOLD_MS = 450;
/** A finger that moved this far is scrolling. */
const MOVED_PX = 10;

/**
 * On a phone a card is chosen by holding it (owner, 2026-12-26), never by a box: once one is chosen a
 * tap on any other card chooses it too, until none is left. The row's own checkbox stays in the page
 * unseen, for screen readers, and is what gets pressed.
 */
export function useLongPressSelect(ref: RefObject<HTMLTableElement | null>) {
  useEffect(() => {
    const table = ref.current!;
    let timer = 0;
    let from = { x: 0, y: 0 };
    let held = false;
    /** The checkbox of the card under the finger; none on a computer, in opened details or where nothing is chosen. */
    const boxOf = (target: EventTarget | null) => {
      if (window.innerWidth >= 768) return null;
      const row = (target as Element).closest('tr');
      return row?.closest('table') === table ? row.querySelector<HTMLInputElement>(":scope > td[data-cell='pick'] input") : null;
    };
    const cancel = () => window.clearTimeout(timer);
    const down = (e: PointerEvent) => {
      cancel();
      held = false;
      const box = boxOf(e.target);
      if (!box || e.button) return;
      from = { x: e.clientX, y: e.clientY };
      timer = window.setTimeout(() => {
        held = true;
        box.click();
        navigator.vibrate?.(15);
      }, HOLD_MS);
    };
    const move = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > MOVED_PX) cancel();
    };
    const click = (e: MouseEvent) => {
      const box = boxOf(e.target);
      if (!box || e.target === box) return;
      const choosing = Number(table.dataset.chosen) > 0; // chosen on another page too
      if (!held && !choosing) return;
      e.preventDefault();
      e.stopPropagation();
      if (!held) box.click(); // the press that held it has chosen it already
      held = false;
    };
    const menu = (e: Event) => boxOf(e.target) && e.preventDefault();
    table.addEventListener('pointerdown', down);
    table.addEventListener('pointermove', move);
    table.addEventListener('pointerup', cancel);
    table.addEventListener('pointercancel', cancel);
    table.addEventListener('click', click, true);
    table.addEventListener('contextmenu', menu);
    return () => {
      cancel();
      table.removeEventListener('pointerdown', down);
      table.removeEventListener('pointermove', move);
      table.removeEventListener('pointerup', cancel);
      table.removeEventListener('pointercancel', cancel);
      table.removeEventListener('click', click, true);
      table.removeEventListener('contextmenu', menu);
    };
  }, [ref]);
}
