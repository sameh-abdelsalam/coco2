import { useEffect, useRef, useState } from 'react';
import { createSignal } from '@/lib/signal';
import { BASE, type Page } from './api';

const changed = createSignal();
let source: EventSource | null = null;
let opened = false;
let again: ReturnType<typeof setTimeout> | undefined;
let gather: ReturnType<typeof setTimeout> | undefined;
/** Grows with every gathered change of the platform, and when the stream comes back after a gap. */
let version = 0;
const bump = () => {
  version++;
  changed.emit();
};

function connect() {
  const s = (source = new EventSource(`${BASE}/events`, { withCredentials: true }));
  // Back after a gap: what changed meanwhile is not known, so every kept answer counts as old.
  s.onopen = () => (opened ? bump() : (opened = true));
  s.onmessage = () => {
    gather ??= setTimeout(() => {
      gather = undefined;
      bump();
    }, 800);
  };
  // The browser gives up for good on any answer that is not a stream (a server restarting).
  s.onerror = () => {
    if (s === source && s.readyState === EventSource.CLOSED) again = setTimeout(connect, 15_000);
  };
}

/**
 * A number that grows when the platform changes (a new store, a payment, a status change, a design
 * request), gathered over 0.8 s; one stream (GET /platform/events, the session cookie) for the whole
 * visit, kept open between pages so an answer read before stays known to be current.
 */
export function usePlatformLive(): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!source) connect();
    return changed.subscribe(() => setTick((n) => n + 1));
  }, []);
  return tick;
}

/** Every answer the panel read, with the platform version it was read at; cleared on sign-out. */
const seen = new Map<string, { value: unknown; at: number }>();
export const clearPlatformMemory = () => {
  seen.clear();
  clearTimeout(again);
  source?.close();
  source = null;
  opened = false;
};

/**
 * The panel's own memory (owner, 2026-12-14): an answer read since nothing changed on the platform
 * shows at once with no read; otherwise the last answer stays on screen while it is read again. A
 * change on the stream, or `again` (after an action), reads again.
 */
export function usePlatformRead<T>(key: string, load: () => Promise<T>, again = 0, delay = 0) {
  const tick = usePlatformLive();
  const [state, setState] = useState<{ data: T | null; failed: boolean }>(() => ({ data: (seen.get(key)?.value as T | undefined) ?? null, failed: false }));
  const last = useRef<{ key: string; again: number; tick: number } | null>(null);
  useEffect(() => {
    const prev = last.current;
    last.current = { key, again, tick };
    const kept = seen.get(key);
    const pushed = !!prev && prev.key === key && (prev.again !== again || prev.tick !== tick);
    if (!pushed && kept && kept.at === version) return setState({ data: kept.value as T, failed: false });
    let live = true;
    const at = version;
    if (kept) setState({ data: kept.value as T, failed: false });
    const t = window.setTimeout(
      () =>
        load().then(
          (value) => {
            seen.set(key, { value, at });
            if (live) setState({ data: value, failed: false });
          },
          () => live && setState({ data: (seen.get(key)?.value as T | undefined) ?? null, failed: true }), // never another tab's rows
        ),
      delay,
    );
    return () => {
      live = false;
      window.clearTimeout(t);
    };
    // `load` is built from the key's own inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, again, tick]);
  return state;
}

const listIds = new WeakMap<object, number>();
let lists = 0;
const listId = (load: object) => {
  if (!listIds.has(load)) listIds.set(load, ++lists);
  return listIds.get(load);
};

/** One page of a panel list for a tab and search; `reload` reads it again after an action. */
export function useList<T, Tab extends string>(load: (tab: Tab, q: string, page: number) => Promise<Page<T, Tab>>, tab: Tab, q: string, page: number) {
  const [again, setAgain] = useState(0);
  // The search is read once typing pauses, not on every key.
  const { data, failed } = usePlatformRead(`list${listId(load)}|${tab}|${q.trim()}|${page}`, () => load(tab, q.trim(), page), again, q ? 300 : 0);
  return { data, failed, reload: () => setAgain((n) => n + 1) };
}
