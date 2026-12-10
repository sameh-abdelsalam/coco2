import { useEffect, useState } from 'react';
import { createSignal, type Signal } from '@/lib/signal';

/**
 * Live areas (PLAN_realtime L3): every live event names the area it changed, the first part of the
 * dashboard address that saved it ("products.changed" from /admin/products/...). A page follows its
 * areas with useLiveTick and reads again, at most once a second, without a loading state.
 */

const signals = new Map<string, Signal>();

function signalOf(area: string): Signal {
  let s = signals.get(area);
  if (!s) signals.set(area, (s = createSignal()));
  return s;
}

/** The area of a live event: "<area>.changed", order.* is orders, inbox.* conversations. */
export function areaOfEvent(event: string): string {
  const family = event.split('.')[0];
  if (family === 'order') return 'orders';
  if (family === 'inbox') return 'conversations';
  if (family === 'notification') return 'notifications';
  return family;
}

/** Tells the pages of an area to read again. */
export const announceArea = (area: string) => signalOf(area).emit();

/** Tells every page to read again: the stream was down and could not say what changed. */
export const announceAll = () => signals.forEach((s) => s.emit());

/** How long a burst of changes is gathered into one read. */
export const LIVE_GATHER_MS = 800;

/**
 * Calls onChange once for a burst of changes in any of the areas: the first change starts a short
 * wait, the ones inside it join that read (a bulk step of 500 orders reads the page once).
 */
export function followAreas(areas: string[], onChange: () => void, wait = LIVE_GATHER_MS): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const bump = () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = undefined;
      onChange();
    }, wait);
  };
  const offs = areas.map((a) => signalOf(a).subscribe(bump));
  return () => {
    clearTimeout(timer);
    offs.forEach((off) => off());
  };
}

/** A number that grows when one of the areas changes: pass it as useLastSeen's `again`. */
export function useLiveTick(...areas: string[]): number {
  return useLiveTickEvery(LIVE_GATHER_MS, areas);
}

/** useLiveTick for a heavy read (the reports): changes are gathered for `wait` ms before it reads again. */
export function useLiveTickEvery(wait: number, areas: string[]): number {
  const [tick, setTick] = useState(0);
  const key = areas.join(',');
  useEffect(() => followAreas(key.split(','), () => setTick((n) => n + 1), wait), [key, wait]);
  return tick;
}
