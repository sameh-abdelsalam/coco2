import { ApiError } from '@/lib/api/client';
import { loadOrders, refreshOrder } from '@/lib/api/orders-api';
import { FIRST_ORDERS_PAGE_QUERY } from '@/components/orders/orders-list-config';
import { loadAttention } from '@/lib/api/attention-api';
import { loadRecords } from '@/lib/api/records';
import { loadIntegrations } from '@/lib/api/integrations-api';
import { loadSettings } from '@/lib/api/settings-api';
import { refreshWhatsApp } from '@/lib/api/whatsapp-api';
import { announceArea } from '@/lib/live-areas';
import { remoteCategories } from '@/lib/categories-store';
import { remoteProducts } from '@/lib/products-store';
import { fetchCustomersPage, FIRST_CUSTOMERS_PAGE_QUERY } from '@/lib/customers-store';
import { remoteDiscounts } from '@/lib/discounts-store';

/**
 * Loading the store's data from the API after sign-in, and reading it again after a change.
 * A step on the server moves more than the order itself (stock, the customer record, damaged
 * goods, return cases, collections, carrier balances), so after any change those lists are read
 * again in one go, a moment later, instead of each screen guessing what changed.
 */

/**
 * A list the signed-in team member has no permission for is left empty instead of stopping the
 * dashboard: one refused list (returns, collections) used to keep a customer-service member from
 * opening the dashboard at all.
 */
const allowed = (p: Promise<unknown>) =>
  p.catch((e) => {
    // Not allowed for this member, or the store is stopped (the stop screen shows; nothing to load).
    if (e instanceof ApiError && (e.status === 403 || e.status === 402)) return;
    throw e;
  });

const sideData = () => Promise.all([allowed(loadRecords(remoteProducts)), allowed(loadRecords(remoteDiscounts)), allowed(loadIntegrations())]);

const SIDE_AREAS = ['products', 'discounts', 'integrations', 'customers', 'returns', 'collections', 'damaged', 'carts', 'stock'];

/** Everything the dashboard shows, loaded once after sign-in (and after the stream reconnects). The first
 * page of the orders list is read too, so the list opens full instead of empty (owner, 2026-11-29). */
export async function loadAllData() {
  // The first customers page too, so the customers list opens with its rows and counters (H-9);
  // a failure there never stops the sign-in.
  await Promise.all([
    allowed(loadOrders(FIRST_ORDERS_PAGE_QUERY)),
    fetchCustomersPage(FIRST_CUSTOMERS_PAGE_QUERY).catch(() => undefined),
    allowed(loadAttention()),
    allowed(loadSettings()),
    allowed(loadRecords(remoteCategories)),
    sideData(),
    allowed(refreshWhatsApp()),
  ]);
}

let timer: number | undefined;
let lastRun = 0;

/**
 * Reads the lists a change may have moved again: half a second after this user's own change, and at
 * most once every 15 seconds for changes made by others (live events), so a busy store with a few
 * team members does not make every open dashboard read whole lists many times a minute (audit A77).
 */
export function refreshSideData(fromOthers = false) {
  window.clearTimeout(timer);
  const wait = fromOthers ? Math.max(500, lastRun + 15000 - Date.now()) : 500;
  timer = window.setTimeout(() => {
    lastRun = Date.now();
    // An order step moves stock, customers, returns, collections and lost pieces: their areas are
    // told, so open screens read again (lib/api/live-stores.ts) and kept answers count as old.
    // shortcut: the server does not yet name the records an order step touched, so whole areas.
    for (const area of SIDE_AREAS) announceArea(area);
  }, wait);
}

/** After a write outside the order steps: the touched orders and the other lists. */
export async function refreshAfter(orderIds: (string | undefined)[]) {
  await Promise.all(orderIds.filter((id): id is string => Boolean(id)).map((id) => refreshOrder(id)));
  refreshSideData();
}
