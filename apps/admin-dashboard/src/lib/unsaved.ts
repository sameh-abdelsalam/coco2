import { useEffect } from 'react';

/** How many save rows and settings steps hold an edit that was not saved. */
let count = 0;

export const hasUnsaved = () => count > 0;

/** Counts an edit while it is not saved, so the guided setup never leaves it by mistake. */
export function useUnsaved(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    count++;
    return () => void count--;
  }, [dirty]);
}
