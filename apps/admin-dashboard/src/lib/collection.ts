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
  // One drop timer per leaving record: a record that comes back (a live read, an undo, a
  // re-save) inside the fade-out window cancels its own drop instead of vanishing after it.
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const cancelLeaving = (ids: string[]) =>
    ids.forEach((id) => {
      const t = timers.get(id);
      if (t) {
        clearTimeout(t);
        timers.delete(id);
        leaving.delete(id);
      }
    });

  const rawSet = (next: T[]) => {
    items = next;
    emit();
  };
  const set: Collection<T>['set'] = (next) => {
    const value = typeof next === 'function' ? next(items) : next;
    // Only a record written again comes back; the others on their way out are in the list untouched.
    const held = new Set(items);
    cancelLeaving(value.filter((x) => !held.has(x)).map((x) => x.id));
    rawSet(value);
  };

  return {
    getAll: () => items,
    get: (id) => items.find((x) => x.id === id),
    set,
    add: (item) => set((prev) => [item, ...prev.filter((x) => x.id !== item.id)]),
    update: (id, patch) => set((prev) => prev.map((x) => (x.id !== id ? x : typeof patch === 'function' ? patch(x) : { ...x, ...patch }))),
    remove: (ids) => {
      if (!items.some((x) => ids.includes(x.id))) return;
      ids.forEach((id) => leaving.add(id));
      // A new list, so every reader re-renders and the rows take `data-leaving`.
      rawSet([...items]);
      ids.forEach((id) => {
        clearTimeout(timers.get(id));
        timers.set(
          id,
          setTimeout(() => {
            timers.delete(id);
            leaving.delete(id);
            rawSet(items.filter((x) => x.id !== id));
          }, LEAVE_MS),
        );
      });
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
