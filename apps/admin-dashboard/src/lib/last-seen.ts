import { useEffect, useState } from 'react';
import { errorMessage } from '@/lib/api/client';

/**
 * The last answer of every screen's read, kept in memory for the whole visit (owner, 2026-12-03: no
 * loading on navigation). A card or page opened again shows what it showed last time at once and
 * reads again in the background; the dots show only when nothing was ever read. Signing out or in
 * opens the dashboard fresh, so nothing of one account reaches another.
 */
const seen = new Map<string, unknown>();

/** The last answer kept under this key, if any. */
export const lastSeen = <T>(key: string): T | undefined => seen.get(key) as T | undefined;

/** Keeps an answer under its key and hands it back. */
export function remember<T>(key: string, value: T): T {
  seen.set(key, value);
  return value;
}

export interface SeenState<T> {
  /** The newest answer for this key, or the last one known while it is read again. */
  data: T | null;
  /** Why the latest read failed (empty when it did not). */
  error: string;
  /** A read is on its way. */
  loading: boolean;
}

/**
 * Reads `load` whenever `key` (or `again`) changes, showing the remembered answer for that key at once (or the
 * previous key's answer while a key never read arrives, so the screen never empties).
 */
export function useLastSeen<T>(key: string, load: (signal: AbortSignal) => Promise<T>, again = 0): SeenState<T> {
  const [state, setState] = useState<SeenState<T>>(() => ({ data: lastSeen<T>(key) ?? null, error: '', loading: true }));
  useEffect(() => {
    const ctrl = new AbortController();
    const known = lastSeen<T>(key);
    setState((s) => ({ data: known ?? s.data, error: '', loading: true }));
    load(ctrl.signal)
      .then((data) => !ctrl.signal.aborted && setState({ data: remember(key, data), error: '', loading: false }))
      .catch((e) => !ctrl.signal.aborted && setState((s) => ({ ...s, error: errorMessage(e), loading: false })));
    return () => ctrl.abort();
    // `load` is built from the key's own inputs, so the key says when to read again; `again`
    // reads the same key once more (a live event) without keeping a copy per event.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, again]);
  return state;
}
