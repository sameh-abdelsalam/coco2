import { loadAttention } from '@/lib/api/attention-api';
import { loadIntegrations } from '@/lib/api/integrations-api';
import { loadRecords } from '@/lib/api/records';
import { loadSettings } from '@/lib/api/settings-api';
import { cartsChanged } from '@/lib/abandoned-carts-store';
import { remoteCategories } from '@/lib/categories-store';
import { collectionsChanged } from '@/lib/collections-store';
import { customersChanged } from '@/lib/customers-store';
import { damagedChanged } from '@/lib/damaged-store';
import { remoteDiscounts } from '@/lib/discounts-store';
import { followAreas } from '@/lib/live-areas';
import { remoteProducts } from '@/lib/products-store';
import { returnsChanged } from '@/lib/returns-store';

/**
 * The dashboard's shared lists follow their areas live (PLAN_realtime L4): a product, customer or
 * setting saved by another member, the worker or the AI shows in every open tab without a reload.
 * Each area reads only its own list, once per burst (followAreas gathers them).
 */
const quiet = (p: Promise<unknown>) => void p.catch(() => undefined);

const follow: Record<string, () => void> = {
  products: () => quiet(loadRecords(remoteProducts)),
  categories: () => quiet(loadRecords(remoteCategories)),
  discounts: () => quiet(loadRecords(remoteDiscounts)),
  integrations: () => quiet(loadIntegrations()),
  settings: () => quiet(loadSettings()),
  customers: () => customersChanged.emit(),
  returns: () => returnsChanged.emit(),
  collections: () => collectionsChanged.emit(),
  damaged: () => damagedChanged.emit(),
  carts: () => cartsChanged.emit(),
};

/** Areas that move the side menu's counters («يحتاج انتباهك»). */
const COUNTED = ['orders', 'returns', 'collections', 'carts', 'conversations'];

/** Starts following; the returned function stops it (sign out). */
export function followStores(): () => void {
  const stops = Object.entries(follow).map(([area, read]) => followAreas([area], read));
  stops.push(followAreas(COUNTED, () => quiet(loadAttention())));
  return () => stops.forEach((s) => s());
}
