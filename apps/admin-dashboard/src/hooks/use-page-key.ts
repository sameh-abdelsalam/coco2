import { useState } from 'react';
import { useLocation } from 'react-router-dom';

/** A move between the steps of one page (SideTabs): the page keeps its place, only the step swaps, from its top. */
export const STEP_MOVE = { state: { tab: true, top: true } } as const;

/**
 * The key of the page frame: a new address opens the page fresh (a list reads its search and status
 * once, on opening), except a move inside the same page (`state.tab`: PageTabs, an opened chat), which
 * keeps the page, its search and its selection as they stand.
 */
export function usePageKey(activePage: string) {
  const { pathname, search, state } = useLocation();
  const address = pathname + search;
  const inside = !!(state as { tab?: boolean } | null)?.tab;
  const [seen, setSeen] = useState({ address, opened: 0 });
  const opened = seen.address === address || inside ? seen.opened : seen.opened + 1;
  if (seen.address !== address) setSeen({ address, opened });
  return { key: `${activePage}:${opened}`, inside };
}
