import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Global Page Scroll Reset Component
 * Ensures every new page navigation starts at the initial scroll position (top of the page).
 * Resets the page viewport and content area without changing the sidebar's own scroll position.
 */
export function ScrollToTop() {
  const { pathname, search, hash, state } = useLocation();

  useEffect(() => {
    // A top tab (PageTabs) switches part of the same page: the page stays where it is. A step (STEP_MOVE) starts at its top.
    const move = state as { tab?: boolean; top?: boolean } | null;
    if (move?.tab && !move.top) return;
    // If there is an intentional hash anchor, scroll to that anchor if it exists
    if (hash) {
      // A malformed escape in the address must not crash navigation.
      let id = hash.slice(1);
      try {
        id = decodeURIComponent(id);
      } catch {
        // Keep the raw id; it simply matches nothing.
      }
      const element = document.getElementById(id);
      if (element) {
        element.scrollIntoView();
        return;
      }
    }

    // 1. Reset standard window and document scroll
    window.scrollTo({
      top: 0,
      left: 0,
      behavior: 'instant',
    });

    if (document.documentElement) {
      document.documentElement.scrollTop = 0;
    }
    if (document.body) {
      document.body.scrollTop = 0;
    }

    // The sidebar content is independently scrollable and must retain its position between routes.
    const pageScrollContainers = document.querySelectorAll('[data-slot="sidebar-inset"]');
    pageScrollContainers.forEach((el) => {
      el.scrollTop = 0;
    });
  }, [pathname, search, hash, state]);

  return null;
}
