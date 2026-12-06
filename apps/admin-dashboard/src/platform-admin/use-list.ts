import { useEffect, useState } from 'react';
import type { Page } from './api';

/** One page of a panel list for a tab and search; `reload` reads it again after an action. */
export function useList<T, Tab extends string>(load: (tab: Tab, q: string, page: number) => Promise<Page<T, Tab>>, tab: Tab, q: string, page: number) {
  const [data, setData] = useState<Page<T, Tab> | null>(null);
  const [failed, setFailed] = useState(false);
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let live = true;
    // The search is read once typing pauses, not on every key.
    const t = window.setTimeout(
      () =>
        load(tab, q.trim(), page).then(
          (d) => live && (setData(d), setFailed(false)),
          () => live && setFailed(true),
        ),
      q ? 300 : 0,
    );
    return () => {
      live = false;
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, q, page, again]);
  return { data, failed, reload: () => setAgain((n) => n + 1) };
}
