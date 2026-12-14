import { useEffect, useState } from 'react';
import { createSignal, type Signal } from '@/lib/signal';

/**
 * Live areas (PLAN_realtime L3): every live event names the area it changed, the first part of the
 * dashboard address that saved it ("products.changed" from /admin/products/...). A page follows its
 * areas with useLiveTick and reads again, at most once a second, without a loading state.
 */

const signals = new Map<string, Signal>();
/** How many times each area changed, and how many times everything did (a stream gap). */
const versions = new Map<string, number>();
let everything = 0;
/** The id the last signal of each area named (one record changed), or '' for the whole area. */
const lastIds = new Map<string, string>();

/**
 * Where the areas stand now: an answer read at this version is still true while none of its areas
 * changed (lib/last-seen.ts keeps it and reads nothing when the screen opens again).
 */
export const areasVersion = (areas: string[]) => `${everything}:${areas.map((a) => versions.get(a) ?? 0).join(',')}`;

/** The record the last signal of an area named, for a listener that updates only that record. */
export const lastIdOf = (area: string) => lastIds.get(area) ?? '';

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

/** Tells the pages of an area to read again; `id` when the signal named one record. */
export const announceArea = (area: string, id = '') => {
  versions.set(area, (versions.get(area) ?? 0) + 1);
  lastIds.set(area, id);
  signalOf(area).emit();
};

/** Tells every page to read again: the stream was down and could not say what changed. */
export const announceAll = () => {
  everything++;
  lastIds.clear();
  signals.forEach((s) => s.emit());
};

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
  useEffect(() => (key ? followAreas(key.split(','), () => setTick((n) => n + 1), wait) : undefined), [key, wait]);
  return tick;
}

/** Every signal of one area at once, ungathered, for a listener that collects the records it named. */
export const onArea = (area: string, listener: () => void) => signalOf(area).subscribe(listener);
