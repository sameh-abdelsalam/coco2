import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { LayoutList } from 'lucide-react';
import { markRecordRead } from '@/lib/notices';
import { PageTabs } from './PageTabs';

/** Counts the page's own PageTabs, so the shell adds a tab row only to a page that has none. */
const OwnTabs = createContext<(() => () => void) | null>(null);

/** Called by a page's PageTabs: while it is shown the shell draws no tab row of its own. */
export function useRegisterOwnTabs(skip: boolean) {
  const register = useContext(OwnTabs);
  // Before paint, so a page with its own tabs never shows the shell's row for a frame.
  useLayoutEffect(() => (skip || !register ? undefined : register()), [register, skip]);
}

/**
 * Every page has top tabs with «الإشعارات» (owner, 2026-12-10): a page with its own PageTabs gets the
 * tab there; any other page gets a row of two tabs, the page itself and its notifications.
 */
export function PageNoticesHost({ title, children }: { title: string; children: ReactNode }) {
  const [own, setOwn] = useState(0);
  const { pathname, search } = useLocation();
  useEffect(() => {
    // Not worth an error: the notification stays unread and the bell still has it.
    markRecordRead(pathname).catch(() => {});
  }, [pathname]);
  // Returning to the page tab keeps its search and filters; only the notices flag goes.
  const q = new URLSearchParams(search);
  q.delete('notices');
  const pageTo = q.toString() ? `${pathname}?${q}` : pathname;
  const register = useState(() => () => {
    setOwn((n) => n + 1);
    return () => setOwn((n) => n - 1);
  })[0];
  return (
    <OwnTabs.Provider value={register}>
      {own === 0 && <PageTabs shell tabs={[{ id: 'page', to: pageTo, label: title, icon: LayoutList }]} active="page" label={`أقسام ${title}`} />}
      {children}
    </OwnTabs.Provider>
  );
}
