import { useCallback, useSyncExternalStore } from 'react';

/**
 * In-memory collection shared by list pages and their create/edit pages. Every store is filled
 * from the API after sign-in (`lib/api/sync.ts`) and kept current by the live stream.
 */
export interface Collection<T extends { id: string }> {
  getAll: () => T[];
  get: (id: string) => T | undefined;
  /** Replaces the whole list, like a React state setter. */
  set: (next: T[] | ((prev: T[]) => T[])) => void;
  add: (item: T) => void;
  update: (id: string, patch: Partial<T> | ((item: T) => T)) => void;
  remove: (ids: string[]) => void;
  subscribe: (listener: () => void) => () => void;
}

/**
 * Records on their way out (owner, 2026-12-03: nothing disappears at once). `remove` marks them
 * first, so their rows fade out (`data-leaving`, see `leavingProps`), and drops them after the
 * closing duration (`--motion-accordion-out`).
 */
const leaving = new Set<string>();
const LEAVE_MS = 140;

/** Props for a record's table row: it fades out while the record is being removed. */
export const leavingProps = (id: string) => (leaving.has(id) ? { 'data-leaving': '' } : {});

export function createCollection<T extends { id: string }>(initial: T[]): Collection<T> {
  let items = initial;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());

  const set: Collection<T>['set'] = (next) => {
    items = typeof next === 'function' ? next(items) : next;
    emit();
  };

  return {
    getAll: () => items,
    get: (id) => items.find((x) => x.id === id),
    set,
    add: (item) => set((prev) => [item, ...prev]),
    update: (id, patch) => set((prev) => prev.map((x) => (x.id !== id ? x : typeof patch === 'function' ? patch(x) : { ...x, ...patch }))),
    remove: (ids) => {
      const drop = new Set(ids);
      if (!items.some((x) => drop.has(x.id))) return;
      ids.forEach((id) => leaving.add(id));
      // A new list, so every reader re-renders and the rows take `data-leaving`.
      set((prev) => [...prev]);
      setTimeout(() => {
        ids.forEach((id) => leaving.delete(id));
        set((prev) => prev.filter((x) => !drop.has(x.id)));
      }, LEAVE_MS);
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** Reads a collection and re-renders on change; returns [items, setItems] like useState. */
export function useCollection<T extends { id: string }>(collection: Collection<T>) {
  const items = useSyncExternalStore(collection.subscribe, collection.getAll);
  const setItems = useCallback((next: T[] | ((prev: T[]) => T[])) => collection.set(next), [collection]);
  return [items, setItems] as const;
}
