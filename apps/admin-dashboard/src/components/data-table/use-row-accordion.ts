import { useCallback, useState } from 'react';

/**
 * Open-accordion state for a data table: only one details panel is open at a time,
 * across all rows. Clicking the open panel's cell again closes it.
 */
export function useRowAccordion<Panel extends string>() {
  const [open, setOpen] = useState<{ id: string; panel: Panel } | null>(null);

  /** True when the row is open; with a panel, only when that panel is the open one. */
  const isOpen = useCallback(
    (id: string, panel?: Panel) => open?.id === id && (!panel || open.panel === panel),
    [open],
  );

  const toggle = useCallback(
    (id: string, panel: Panel) => setOpen((cur) => (cur?.id === id && cur.panel === panel ? null : { id, panel })),
    [],
  );

  return { open, isOpen, toggle, close: () => setOpen(null) };
}
