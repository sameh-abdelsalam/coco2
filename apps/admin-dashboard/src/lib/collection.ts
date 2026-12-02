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
      set((prev) => prev.filter((x) => !drop.has(x.id)));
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
