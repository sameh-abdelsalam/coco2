import { useCallback, useEffect, useMemo, useState } from 'react';

export type HeaderCheckState = 'unchecked' | 'checked' | 'indeterminate';

interface UseRowSelectionOptions<T> {
  /** Rows currently rendered on the page. "Select all" only ever covers these. */
  pageRows: T[];
  /** Every row that matches the current filters (all pages). Selected ids outside this set are dropped. */
  availableRows: T[];
  getId: (row: T) => string;
}

/**
 * Shared row-selection state for every data table.
 * - Select-all toggles only the current page.
 * - When filters change, ids that are no longer in the filtered result are pruned,
 *   so hidden rows can never be acted upon.
 * - Changing page never adds ids by itself.
 */
export function useRowSelection<T>({ pageRows, availableRows, getId }: UseRowSelectionOptions<T>) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set());

  const availableKey = useMemo(() => availableRows.map(getId).join('|'), [availableRows, getId]);

  useEffect(() => {
    const allowed = new Set(availableKey ? availableKey.split('|') : []);
    setSelected((prev) => {
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (allowed.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [availableKey]);

  const pageIds = useMemo(() => pageRows.map(getId), [pageRows, getId]);

  const selectedOnPage = pageIds.filter((id) => selected.has(id)).length;
  const headerState: HeaderCheckState =
    selectedOnPage === 0 ? 'unchecked' : selectedOnPage === pageIds.length ? 'checked' : 'indeterminate';

  const isSelected = useCallback((id: string) => selected.has(id), [selected]);

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const togglePage = useCallback(() => {
    setSelected((prev) => {
      const next = new Set(prev);
      const allOn = pageIds.length > 0 && pageIds.every((id) => next.has(id));
      pageIds.forEach((id) => (allOn ? next.delete(id) : next.add(id)));
      return next;
    });
  }, [pageIds]);

  const clear = useCallback(() => setSelected(new Set()), []);

  const selectedRows = useMemo(
    () => availableRows.filter((r) => selected.has(getId(r))),
    [availableRows, selected, getId],
  );

  return {
    selectedIds: selected,
    selectedRows,
    count: selected.size,
    headerState,
    isSelected,
    toggle,
    togglePage,
    clear,
  };
}

export type RowSelection<T> = ReturnType<typeof useRowSelection<T>>;
