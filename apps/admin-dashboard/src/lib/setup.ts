import type { Integration } from '@/lib/integrations-store';
import type { Product } from '@/lib/products-data';
import type { StoreSettings } from '@/lib/settings-store';

/**
 * The guided setup of a store (owner, 2026-12-25): its steps from the most to the least needed by an
 * Egyptian merchant. The first four are measured from the store itself, never from a press; the rest
 * work with their defaults, so they are done once the owner went through them.
 */
export const SETUP_STEPS = ['store', 'products', 'shipping', 'payments', 'confirmation', 'customers', 'channels', 'carts', 'design', 'account'] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

/** Without these no order can be placed (the same rules the store's checkout uses). */
export const NEEDED: readonly SetupStep[] = ['products', 'shipping', 'payments'];

type Input = { settings: StoreSettings; products: Pick<Product, 'status'>[]; apps: Integration[] };

/** A payment method the checkout offers (`offered`, services/api internal/storefront/config.go). */
const offered = (a: Integration) => a.kind === 'payment' && a.installed && a.enabled && (a.id === 'cod' || !!a.settings.accounts?.some((x) => x.trim()));

/** A shipping method with a price in one governorate at least. */
const priced = (a: Integration) => a.kind === 'shipping' && a.installed && a.enabled && Object.values(a.settings.rates ?? {}).some((r) => r.ships && r.price != null);

/** The steps still to do, in their order. */
export function setupLeft({ settings, products, apps }: Input): SetupStep[] {
  const measured: Partial<Record<SetupStep, boolean>> = {
    store: !!(settings.store.phone.trim() || settings.store.whatsapp.trim()),
    products: products.some((p) => p.status === 'published'),
    shipping: apps.some(priced),
    payments: apps.some(offered),
  };
  return SETUP_STEPS.filter((s) => !(measured[s] ?? settings.setup.reviewed.includes(s)));
}
