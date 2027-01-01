import { useLayoutEffect, useSyncExternalStore } from 'react';

interface Section {
  name: string;
  about?: string;
}

/** What is open inside the page (a tab, a method, a record), shown in the header after the page's title. */
let section: Section | null = null;
const listeners = new Set<() => void>();
const set = (next: Section | null) => {
  section = next;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/**
 * Names what is open inside the page, and what it is for, while the calling screen is shown.
 * PageTabs, SideTabs and DetailsHeader call it, so a page with tabs or a record needs nothing of its own.
 */
export function useSectionTitle(name: string | undefined, about?: string) {
  useLayoutEffect(() => {
    if (!name) return;
    set({ name, about });
    return () => set(null);
  }, [name, about]);
}

/** The header's two lines: "السلات المتروكة: الإعدادات"; a title that already says it stays alone ("المنتجات"). */
export const headerLines = (page: { title: string; description: string }, open: Section | null) => ({
  title: !open || page.title.includes(open.name) ? page.title : `${page.title}: ${open.name}`,
  description: open?.about ?? page.description,
});

export const useHeaderLines = (page: { title: string; description: string }) =>
  headerLines(
    page,
    useSyncExternalStore(subscribe, () => section),
  );
