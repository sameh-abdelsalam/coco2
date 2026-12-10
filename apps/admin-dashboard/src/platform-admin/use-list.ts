import { useEffect, useState } from 'react';
import { createSignal } from '@/lib/signal';
import { BASE, type Page } from './api';

const changed = createSignal();
let source: EventSource | null = null;
let users = 0;
let gather: ReturnType<typeof setTimeout> | undefined;

/**
 * A number that grows when the platform changes (a new store, a payment, a status change, a design
 * request), gathered over 0.8 s; one stream (GET /platform/events, the session cookie) for every page.
 */
export function usePlatformLive(): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (users++ === 0) {
      source = new EventSource(`${BASE}/events`, { withCredentials: true });
      source.onmessage = () => {
        gather ??= setTimeout(() => {
          gather = undefined;
          changed.emit();
        }, 800);
      };
    }
    const off = changed.subscribe(() => setTick((n) => n + 1));
    return () => {
      off();
      if (--users === 0) {
        source?.close();
        source = null;
      }
    };
  }, []);
  return tick;
}

/** One page of a panel list for a tab and search; `reload` reads it again after an action. */
export function useList<T, Tab extends string>(load: (tab: Tab, q: string, page: number) => Promise<Page<T, Tab>>, tab: Tab, q: string, page: number) {
  const [data, setData] = useState<Page<T, Tab> | null>(null);
  const [failed, setFailed] = useState(false);
  const [again, setAgain] = useState(0);
  const live = usePlatformLive();
  useEffect(() => {
    let live = true;
    // The search is read once typing pauses, not on every key.
    const t = window.setTimeout(
      () =>
        load(tab, q.trim(), page).then(
          (d) => live && (setData(d), setFailed(false)),
          () => live && setFailed(true),
        ),
      q ? 300 : 0,
    );
    return () => {
      live = false;
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, q, page, again, live]);
  return { data, failed, reload: () => setAgain((n) => n + 1) };
}
