import { OWN_COURIERS, integrationsStore } from '@/lib/integrations-store';
import { useCollection } from '@/lib/collection';
import type { FullOrder } from '@/types';
import type { StatusOption } from '@/components/data-table';

/** Who an order's shipment can be assigned to: a shipping company or one of the store's couriers. */
export interface CarrierOption extends StatusOption {
  group: 'company' | 'courier';
}

const COMPANY_SOLID = 'bg-[var(--c-brand)]';
const COURIER_SOLID = 'bg-[var(--c-text)]';

/**
 * Carrier options built from the shipping companies and the store's couriers. The order's current carrier is always kept in the list, even if its app
 * was removed, so the accordion can show what is selected.
 */
export function useCarrierOptions(order?: FullOrder): CarrierOption[] {
  const [all] = useCollection(integrationsStore);
  const apps = all.filter((a) => a.kind === 'shipping');

  const companies: CarrierOption[] = apps
    .filter((a) => a.id !== OWN_COURIERS && a.installed && a.enabled)
    .map((a) => ({ id: a.id, label: a.name, solid: COMPANY_SOLID, group: 'company' }));

  // The couriers the merchant added, while they are on (owner, 2027-01-02: back with the settings page).
  const own = apps.find((a) => a.id === OWN_COURIERS && a.installed && a.enabled);
  const couriers: CarrierOption[] = (own?.settings.couriers ?? [])
    .map((c) => c.name.trim())
    .filter(Boolean)
    .map((name) => ({ id: `courier:${name}`, label: name, solid: COURIER_SOLID, group: 'courier' }));
  const options = [...companies, ...couriers];
  if (order && order.carrier && !options.some((o) => o.id === order.carrier)) {
    const isCourier = order.carrier.startsWith('courier:');
    options.unshift({
      id: order.carrier,
      label: order.carrierLabel,
      solid: isCourier ? COURIER_SOLID : COMPANY_SOLID,
      group: isCourier ? 'courier' : 'company',
    });
  }
  return options;
}
