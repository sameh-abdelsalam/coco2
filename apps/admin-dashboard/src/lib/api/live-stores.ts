import { loadAttention } from '@/lib/api/attention-api';
import { loadIntegrations } from '@/lib/api/integrations-api';
import { ApiError } from '@/lib/api/client';
import { loadRecord, loadRecords, type RemoteResource } from '@/lib/api/records';
import { loadSettings } from '@/lib/api/settings-api';
import { cartsChanged } from '@/lib/abandoned-carts-store';
import { refusedChanged } from '@/lib/refused-checkouts';
import { remoteCategories } from '@/lib/categories-store';
import { collectionsChanged } from '@/lib/collections-store';
import { customersChanged } from '@/lib/customers-store';
import { damagedChanged } from '@/lib/damaged-store';
import { remoteDiscounts } from '@/lib/discounts-store';
import { followAreas, lastIdOf, LIVE_GATHER_MS, onArea } from '@/lib/live-areas';
import { remoteProducts } from '@/lib/products-store';
import { returnsChanged } from '@/lib/returns-store';

/**
 * The dashboard's shared lists follow their areas live (PLAN_realtime L4): a product, customer or
 * setting saved by another member, the worker or the AI shows in every open tab without a reload.
 * Each area reads only its own list, once per burst (followAreas gathers them).
 */
const quiet = (p: Promise<unknown>) => void p.catch(() => undefined);

/** Past this many named records in one burst, one read of the whole list is cheaper. */
const MANY = 10;

/**
 * A kept list follows its area record by record: a signal that names one record reads only that
 * record (deleted on the server: it leaves the list); a signal with no id, or a burst of many, reads
 * the whole list once.
 */
function followRecords<T extends { id: string }>(area: string, r: RemoteResource<T>): () => void {
  let ids: Set<string> | 'all' = new Set();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const one = (id: string) =>
    loadRecord(r, id).catch((e) => {
      if (e instanceof ApiError && e.status === 404) r.store.remove([id]);
    });
  const off = onArea(area, () => {
    const id = lastIdOf(area);
    if (ids !== 'all') {
      if (id) ids.add(id);
      else ids = 'all';
    }
    timer ??= setTimeout(() => {
      timer = undefined;
      const batch = ids;
      ids = new Set();
      quiet(batch === 'all' || batch.size > MANY ? loadRecords(r) : Promise.all([...batch].map(one)));
    }, LIVE_GATHER_MS);
  });
  return () => {
    clearTimeout(timer);
    off();
  };
}

const follow: Record<string, () => void> = {
  categories: () => quiet(loadRecords(remoteCategories)),
  discounts: () => quiet(loadRecords(remoteDiscounts)),
  integrations: () => quiet(loadIntegrations()),
  settings: () => quiet(loadSettings()),
  customers: () => customersChanged.emit(),
  returns: () => returnsChanged.emit(),
  collections: () => collectionsChanged.emit(),
  damaged: () => damagedChanged.emit(),
  carts: () => cartsChanged.emit(),
  'refused-checkouts': () => refusedChanged.emit(),
};

/** Areas that move the side menu's counters («يحتاج انتباهك»). */
const COUNTED = ['orders', 'returns', 'collections', 'carts', 'damaged'];

/** Starts following; the returned function stops it (sign out). */
export function followStores(): () => void {
  const stops = Object.entries(follow).map(([area, read]) => followAreas([area], read));
  // Only products have a one-record read (GET /admin/products/{id}); categories and discounts read their list.
  stops.push(followRecords('products', remoteProducts));
  stops.push(followAreas(COUNTED, () => quiet(loadAttention())));
  return () => stops.forEach((s) => s());
}
