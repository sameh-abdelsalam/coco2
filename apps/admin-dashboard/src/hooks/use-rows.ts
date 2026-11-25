import { useState } from 'react';

/** An editable list of form rows (each with a stable numeric `key`) with add, remove and update. */
export function useRows<T extends { key: number }>(make: () => T, initial: T[] = []) {
  const [rows, setRows] = useState<T[]>(initial);
  return {
    rows,
    add: () => setRows((r) => [...r, make()]),
    remove: (k: number) => setRows((r) => r.filter((x) => x.key !== k)),
    update: (k: number, patch: Partial<T>) => setRows((r) => r.map((x) => (x.key === k ? { ...x, ...patch } : x))),
  };
}
