import { useEffect } from 'react';

let base = document.title;
let unread = 0;
const render = () => {
  document.title = (unread ? `(${unread > 99 ? '99+' : unread}) ` : '') + base;
};

/** The unread notifications ahead of the tab's name, "(3) CoCo Orders | ..." (owner, 2026-12-14), seen from another tab. */
export function setTitleUnread(count: number) {
  unread = count;
  render();
}

/** Names the browser tab "CoCo Orders | <page>" while the calling screen is shown; null leaves the tab as it is. */
export function useDocumentTitle(page: string | null) {
  useEffect(() => {
    if (!page) return;
    base = `CoCo Orders | ${page}`;
    render();
  }, [page]);
}
