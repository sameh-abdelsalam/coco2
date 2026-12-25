import { useEffect } from 'react';

/** How many open settings steps hold an edit that was not saved. */
let count = 0;

export const hasUnsaved = () => count > 0;

/** Counts a settings step while its edit is not saved, so the guided setup never leaves it by mistake. */
export function useUnsaved(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    count++;
    return () => void count--;
  }, [dirty]);
}
