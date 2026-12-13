import { integrationsStore } from '@/lib/integrations-store';
import { useCollection } from '@/lib/collection';
import type { FullOrder } from '@/types';
import type { StatusOption } from '@/components/data-table';

/** Who an order's shipment can be assigned to: a shipping company or one of the store's couriers. */
export interface CarrierOption extends StatusOption {
  group: 'company' | 'courier';
}

const COURIERS_APP = 'own_couriers';
const COMPANY_SOLID = 'bg-[var(--c-brand)]';
const COURIER_SOLID = 'bg-[var(--c-text)]';

/**
 * Carrier options built from the shipping companies. The order's current carrier is always kept in the list, even if its app
 * was removed, so the accordion can show what is selected.
 */
export function useCarrierOptions(order?: FullOrder): CarrierOption[] {
  const [all] = useCollection(integrationsStore);
  const apps = all.filter((a) => a.kind === 'shipping');

  const companies: CarrierOption[] = apps
    .filter((a) => a.id !== COURIERS_APP && a.installed && a.enabled)
    .map((a) => ({ id: a.id, label: a.name, solid: COMPANY_SOLID, group: 'company' }));

  // Store couriers are hidden (owner, 2026-12-10): shipping is by companies only, a private one or one
  // linked by API. An order already with a courier still shows it below.
  const options = [...companies];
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
