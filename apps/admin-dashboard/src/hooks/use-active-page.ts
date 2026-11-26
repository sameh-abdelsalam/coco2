import { useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { PAGE_METADATA } from '@/lib/page-metadata';

/** Modules whose records open the shared create page in edit mode at /<module>/<id>/edit. */
const EDIT_ROUTE = /^\/(orders|products|categories|customers|discounts|damaged|team)\/([^/]+)\/edit\/?$/;
/** Order details page: /orders/<id> (not "new"). */
const ORDER_ROUTE = /^\/orders\/(?!new\/?$)([^/]+)\/?$/;
/** App settings pages of the app-store modules: /payments/<app-id>, /shipping/<app-id>. */
const APP_ROUTE = /^\/(payments|shipping)\/([^/]+)\/?$/;
/** Settings tabs: /settings/<tab>. */
const SETTINGS_ROUTE = /^\/settings(?:\/([^/]+))?\/?$/;

/**
 * Reads the current URL into a page id (a PAGE_METADATA key such as "orders", "orders/new",
 * "orders/edit", "payments/app" or "settings") plus the ids the page needs.
 * Unknown paths fall back to "home".
 */
export function useActivePage() {
  const location = useLocation();
  const editMatch = location.pathname.match(EDIT_ROUTE);
  const appMatch = location.pathname.match(APP_ROUTE);
  const orderMatch = location.pathname.match(ORDER_ROUTE);
  const settingsMatch = location.pathname.match(SETTINGS_ROUTE);

  const activePage = useMemo(() => {
    if (editMatch) return `${editMatch[1]}/edit`;
    if (appMatch) return `${appMatch[1]}/app`;
    if (orderMatch) return 'orders/details';
    if (settingsMatch) return 'settings';
    const path = location.pathname.replace(/^\//, '');
    if (!path || path === 'dashboard' || path === 'home') return 'home';
    if (PAGE_METADATA[path]) return path;
    const trimmed = path.replace(/\/$/, '');
    if (PAGE_METADATA[trimmed]) return trimmed;
    return 'home';
  }, [location.pathname]); // The matches are derived from the pathname, so it is the only dependency.

  return {
    activePage,
    /** Record id on an edit page. */
    editId: editMatch?.[2],
    /** Order id on the order details page. */
    orderId: orderMatch?.[1],
    /** App id on a payment or shipping app settings page. */
    appId: appMatch?.[2],
    /** Tab on the settings page. */
    settingsTab: settingsMatch?.[1],
  };
}
