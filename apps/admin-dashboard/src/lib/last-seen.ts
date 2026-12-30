import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '@/lib/api/client';
import { areasVersion, useLiveTickEvery, LIVE_GATHER_MS } from '@/lib/live-areas';

/**
 * The last answer of every screen's read, kept in memory for the whole visit (owner, 2026-12-03: no
 * loading on navigation; 2026-12-14: no read at all when nothing changed). Each answer remembers the
 * version of the live areas it was read at: a screen opened again shows it at once and asks the
 * server nothing while none of its areas changed; when one did, it reads once, quietly, the old
 * answer staying on screen. Signing out or in opens the dashboard fresh, so nothing of one account
 * reaches another.
 */
interface Entry {
  value: unknown;
  /** areasVersion at the moment the read started; undefined for an answer kept by hand. */
  version?: string;
  at: number;
}
const seen = new Map<string, Entry>();

/**
 * Kept across a reload of the tab (owner, 2026-12-14): the answers go to sessionStorage, per member
 * and per build (the build id vite stamps in, so an old shape never comes back after a deploy).
 * The tab's storage ends with the tab and on sign-out. A restored answer has no version: it
 * shows at once and is read again quietly, since what changed while the page was away is not known.
 */
const BUILD = String(import.meta.env.VITE_BUILD_ID || import.meta.url);
let storeKey = '';
let saving: ReturnType<typeof setTimeout> | undefined;

function save() {
  if (!storeKey || saving) return;
  saving = setTimeout(() => {
    saving = undefined;
    const out: Record<string, unknown> = {};
    seen.forEach((e, k) => (out[k] = e.value));
    try {
      const text = JSON.stringify({ build: BUILD, out });
      if (text.length < 4_000_000) sessionStorage.setItem(storeKey, text);
    } catch {
      /* full or not allowed: memory still works for this visit */
    }
  }, 1000);
}

/** Brings back this member's answers after a reload (AuthGate, once signed in). */
export function restoreSeen(userId: string) {
  const key = `coco-seen:${userId}`;
  // Another member's answers still in memory (a sign-in without the fresh page) never carry over,
  // and never get saved under this member's key.
  if (storeKey && storeKey !== key) seen.clear();
  storeKey = key;
  try {
    const kept = JSON.parse(sessionStorage.getItem(storeKey) ?? 'null') as { build: string; out: Record<string, unknown> } | null;
    if (kept?.build !== BUILD) return;
    for (const [k, value] of Object.entries(kept.out)) if (!seen.has(k)) seen.set(k, { value, at: 0 });
  } catch {
    /* a damaged copy is ignored */
  }
}

/** Forgets every answer, in memory and in the tab (sign-out). */
export function forgetSeen() {
  seen.clear();
  clearTimeout(saving);
  saving = undefined;
  try {
    if (storeKey) sessionStorage.removeItem(storeKey);
  } catch {
    /* blocked storage: memory is already forgotten */
  }
  storeKey = '';
}

function keep(key: string, entry: Entry) {
  seen.set(key, entry);
  save();
}

/** The last answer kept under this key, if any. */
export const lastSeen = <T>(key: string): T | undefined => seen.get(key)?.value as T | undefined;

/** Keeps an answer under its key and hands it back (read again on the next open). */
export function remember<T>(key: string, value: T): T {
  keep(key, { value, at: Date.now() });
  return value;
}

/**
 * Whether the answer under `key` is still true: read at the current version of its areas, and
 * younger than `maxAge` when the data also changes outside the live signals (Meta, carriers).
 */
export function isFresh(key: string, areas: string[], maxAge?: number): boolean {
  const e = seen.get(key);
  return !!e && areas.length > 0 && e.version === areasVersion(areas) && (!maxAge || Date.now() - e.at < maxAge);
}

/** Keeps an answer read at `version` (taken when the read started, so a change during it is not lost). */
export function rememberAt<T>(key: string, value: T, version: string): T {
  keep(key, { value, version, at: Date.now() });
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

export interface SeenOptions {
  /** The live areas whose signals change this answer; without any, every open reads again. */
  areas?: string[];
  /** Grows to read again now (a button, a write on this screen). */
  again?: number;
  /** For data that changes outside the live signals: read again on open once older than this (ms). */
  maxAge?: number;
  /** How long a burst of signals is gathered before reading (heavy reads: the reports). */
  wait?: number;
}

/**
 * Shows the remembered answer for `key` at once and reads `load` only when it is not fresh (see
 * isFresh), when `again` grows, or when one of `areas` changes while the screen is open. While a key
 * never read arrives, the previous key's answer stays, so the screen never empties.
 */
export function useLastSeen<T>(key: string, load: (signal: AbortSignal) => Promise<T>, options: SeenOptions = {}): SeenState<T> {
  const { areas = [], again = 0, maxAge, wait = LIVE_GATHER_MS } = options;
  const tick = useLiveTickEvery(wait, areas);
  const [state, setState] = useState<SeenState<T>>(() => ({ data: lastSeen<T>(key) ?? null, error: '', loading: !isFresh(key, areas, maxAge) }));
  // Data that changes outside the signals (Meta, carriers, the message log) is read again when
  // its age passes, also while the screen stays open: maxAge is a bound, not only an open check.
  const [aged, setAged] = useState(0);
  useEffect(() => {
    if (!maxAge) return;
    const at = seen.get(key)?.at ?? 0;
    const left = at ? at + maxAge - Date.now() : 0;
    if (left <= 0 && !state.error) return; // a read is on its way; its answer sets the next wait
    const t = setTimeout(() => setAged((n) => n + 1), left > 0 ? left : maxAge);
    return () => clearTimeout(t);
  }, [key, maxAge, state]);
  // What made the last run: a new key reads only when not fresh; a signal or `again` always reads.
  const last = useRef<{ key: string; again: number; tick: number; aged: number } | null>(null);
  useEffect(() => {
    const prev = last.current;
    last.current = { key, again, tick, aged };
    const known = lastSeen<T>(key);
    const pushed = !!prev && prev.key === key && (prev.again !== again || prev.tick !== tick || prev.aged !== aged);
    if (!pushed && isFresh(key, areas, maxAge)) {
      setState({ data: known ?? null, error: '', loading: false });
      return;
    }
    const ctrl = new AbortController();
    const version = areasVersion(areas);
    setState((s) => ({ data: known ?? s.data, error: '', loading: true }));
    load(ctrl.signal)
      .then((data) => !ctrl.signal.aborted && setState({ data: rememberAt(key, data, version), error: '', loading: false }))
      .catch((e) => !ctrl.signal.aborted && setState({ data: lastSeen<T>(key) ?? null, error: errorMessage(e), loading: false })); // never another key's answer
    return () => ctrl.abort();
    // `load` and `areas` are built from the key's own inputs, so the key says when to read again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, again, tick, aged]);
  return state;
}

/** useLastSeen with its own «read again now» for a screen's buttons and writes. */
export function useRead<T>(key: string, load: (signal: AbortSignal) => Promise<T>, options: SeenOptions = {}): SeenState<T> & { reload: () => void } {
  const [again, setAgain] = useState(0);
  const state = useLastSeen(key, load, { ...options, again: (options.again ?? 0) + again });
  return { ...state, reload: () => setAgain((n) => n + 1) };
}
