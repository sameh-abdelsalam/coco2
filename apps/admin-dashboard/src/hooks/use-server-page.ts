import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCollection, type Collection } from '@/lib/collection';
import type { Signal } from '@/lib/signal';
import { areasVersion } from '@/lib/live-areas';
import { notify } from '@/lib/notify';
import { errorMessage, storeStopped } from '@/lib/api/client';

/** Wait after the last key typed in the search, or after a change signal, before asking the server. */
const DELAY_MS = 300;

/** One page of a list as the server filtered it: the ids in order, the total and the tab counters. */
export interface ServerPage {
  ids: string[];
  total: number;
  tabCounts: Record<string, number>;
}

/** A list read from the server page by page (orders, customers, abandoned carts). */
export interface ServerList<T extends { id: string }, P extends ServerPage> {
  /** The cache the rows are read from (a step on a record shows at once). */
  store: Collection<T>;
  /** Reads one page (and puts its records in the cache). */
  fetchPage: (query: string) => Promise<P>;
  /** The last answer for a query, so the table opens full instead of empty. */
  cached?: (query: string) => P | null;
  /** Told when the server's records may have changed (live stream, delete, a write). */
  changed: Signal;
  /** The live areas of these records: a page read since none of them changed opens with no read. */
  areas: string[];
  /** Notification title when a page cannot be read. */
  errorTitle: string;
}

/** Every page each list read, with the version of its areas when the read started. */
const pages = new WeakMap<object, Map<string, { page: ServerPage; version: string }>>();
const memoryOf = (list: object) => {
  let m = pages.get(list);
  if (!m) pages.set(list, (m = new Map()));
  return m;
};

/**
 * One page of a list, read from the server with the filters on screen (owner, 2026-11-28/29:
 * big lists on the server). Read again when the query changes (typing waits a moment) and when
 * the list's change signal fires; while a new page loads, the rows on screen stay.
 */
export function useServerPage<T extends { id: string }, P extends ServerPage>(list: ServerList<T, P>, query: string, searchKey: string) {
  const [items] = useCollection(list.store);
  const known = (q: string) => (memoryOf(list).get(q)?.page as P | undefined) ?? list.cached?.(q) ?? null;
  const fresh = (q: string) => memoryOf(list).get(q)?.version === areasVersion(list.areas);
  const [page, setPage] = useState<P | null>(() => known(query));
  const [loading, setLoading] = useState(() => !fresh(query));
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  // Callers may build the list object inline: its identity must not restart the read every render.
  const listRef = useRef(list);
  listRef.current = list;

  const load = useCallback(async () => {
    const ticket = ++latest.current;
    const current = listRef.current;
    const cached = (memoryOf(current).get(query)?.page as P | undefined) ?? current.cached?.(query);
    if (cached) setPage(cached);
    setLoading(true);
    const version = areasVersion(current.areas);
    try {
      const res = await current.fetchPage(query);
      memoryOf(current).set(query, { page: res, version });
      if (ticket === latest.current) {
        setPage(res);
        setFailed(false);
      }
    } catch (e) {
      if (ticket === latest.current) {
        setFailed(true);
        if (!storeStopped(e)) notify.error(current.errorTitle, { description: errorMessage(e), group: `server-page:${current.errorTitle}` });
      }
    } finally {
      if (ticket === latest.current) setLoading(false);
    }
  }, [query]);

  // Typing waits a moment; any other filter or page change reads at once.
  const lastSearch = useRef(searchKey);
  useEffect(() => {
    const typed = lastSearch.current !== searchKey;
    lastSearch.current = searchKey;
    if (!typed) {
      // Opened again with nothing changed since: the page on screen is the server's, no read.
      if (fresh(query)) {
        latest.current++;
        setPage(known(query));
        setLoading(false);
        return;
      }
      void load();
      return;
    }
    const timer = window.setTimeout(() => void load(), DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [load, searchKey]);

  useEffect(() => {
    let timer: number | undefined;
    const unsubscribe = listRef.current.changed.subscribe(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void load(), DELAY_MS);
    });
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, [list.changed, load]);

  const rows = useMemo(() => {
    const byId = new Map(items.map((x) => [x.id, x]));
    return (page?.ids ?? []).map((id) => byId.get(id)).filter((x): x is T => !!x);
  }, [items, page]);

  // `failed`: the list has no answer at all because reading it failed, so the table says so
  // instead of "no items" (a failed refresh keeps the rows on screen and only notifies).
  return { rows, page, total: page?.total ?? 0, tabCounts: page?.tabCounts ?? {}, loading: loading && !page, failed: failed && !page && !loading, reload: load };
}
