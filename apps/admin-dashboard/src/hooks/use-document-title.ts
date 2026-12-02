import { useEffect } from 'react';

/** Names the browser tab "CoCo Orders | <page>" while the calling screen is shown; null leaves the tab as it is. */
export function useDocumentTitle(page: string | null) {
  useEffect(() => {
    if (page) document.title = `CoCo Orders | ${page}`;
  }, [page]);
}
