import { useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { PAGE_METADATA } from '@/lib/page-metadata';

/** Modules whose records open the shared create page in edit mode at /<module>/<id>/edit. */
const EDIT_ROUTE = /^\/(orders|products|categories|customers|discounts|damaged|team|landing)\/(?!new\/edit\/?$)([^/]+)\/edit\/?$/;
/** A record's own page: /orders/<id>, /products/<id>, /customers/<id> (not "new"). */
const DETAILS_ROUTE = /^\/(orders|products|customers)\/(?!new\/?$)([^/]+)\/?$/;
/** App settings pages of the app-store modules: /payments/<app-id>, /shipping/<app-id>. */
const APP_ROUTE = /^\/(payments|shipping)\/(?!new\/?$)([^/]+)\/?$/;
/** Pages with tabs in the address: /settings/<tab>, /setup/<step>, /design/<tab>, /abandoned-carts/<tab>, /suspect-orders/<tab>. */
const TAB_ROUTE = /^\/(settings|setup|design|abandoned-carts|suspect-orders)(?:\/([^/]+))?\/?$/;

/**
 * Reads the current URL into a page id (a PAGE_METADATA key such as "orders", "orders/new",
 * "orders/edit", "payments/app" or "settings") plus the ids the page needs.
 * Unknown paths fall back to "home".
 */
const decode = (v: string | undefined) => {
  if (!v) return v;
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
};

export function useActivePage() {
  const location = useLocation();
  const editMatch = location.pathname.match(EDIT_ROUTE);
  const appMatch = location.pathname.match(APP_ROUTE);
  const detailsMatch = location.pathname.match(DETAILS_ROUTE);
  const tabMatch = location.pathname.match(TAB_ROUTE);

  const activePage = useMemo(() => {
    if (editMatch) return `${editMatch[1]}/edit`;
    if (appMatch) return `${appMatch[1]}/app`;
    if (detailsMatch) return `${detailsMatch[1]}/details`;
    if (tabMatch) return tabMatch[1];
    const path = location.pathname.replace(/^\//, '');
    if (!path || path === 'dashboard' || path === 'home') return 'home';
    if (path === 'ads' || path === 'ads/') return 'ads/performance';
    // Own keys only: a path such as "/constructor" must not match an inherited object member.
    if (Object.hasOwn(PAGE_METADATA, path)) return path;
    const trimmed = path.replace(/\/$/, '');
    if (Object.hasOwn(PAGE_METADATA, trimmed)) return trimmed;
    return 'home';
  }, [location.pathname]); // The matches are derived from the pathname, so it is the only dependency.

  return {
    activePage,
    /** Record id on an edit page. */
    editId: decode(editMatch?.[2]),
    /** Record id on a details page (order, product, customer). */
    detailsId: decode(detailsMatch?.[2]),
    /** App id on a payment or shipping app settings page. */
    appId: decode(appMatch?.[2]),
    /** Side tab on a tabbed page (settings, design, abandoned carts). */
    tab: decode(tabMatch?.[2]),
  };
}
