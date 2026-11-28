import { integrationsStore } from '@/lib/integrations-store';
import { useCollection } from '@/lib/collection';
import type { FullOrder } from '@/types';
import type { StatusOption } from '@/components/data-table';

/** Who an order's shipment can be assigned to: a shipping company or one of the store's couriers. */
export interface CarrierOption extends StatusOption {
  group: 'company' | 'courier';
}

const COURIERS_APP = 'own_couriers';
const COMPANY_SOLID = 'bg-[#3A0CF0]';
const COURIER_SOLID = 'bg-[#333333]';

/** Couriers id prefix, so a courier name never collides with a company id. */
export const courierId = (name: string) => `courier:${name}`;

/**
 * Carrier options built from the shipping apps (companies) and the couriers saved in
 * "مناديب المتجر". The order's current carrier is always kept in the list, even if its app
 * was removed, so the accordion can show what is selected.
 */
export function useCarrierOptions(order?: FullOrder): CarrierOption[] {
  const [all] = useCollection(integrationsStore);
  const apps = all.filter((a) => a.kind === 'shipping');

  const companies: CarrierOption[] = apps
    .filter((a) => a.id !== COURIERS_APP && a.installed)
    .map((a) => ({ id: a.id, label: a.name, solid: COMPANY_SOLID, group: 'company' }));

  const named = (apps.find((a) => a.id === COURIERS_APP)?.settings.couriers ?? [])
    .map((c) => c.name.trim())
    .filter(Boolean);
  const couriers: CarrierOption[] = (named.length ? named : ['مندوب المتجر']).map((name) => ({
    id: courierId(name),
    label: name,
    solid: COURIER_SOLID,
    group: 'courier',
  }));

  const options = [...companies, ...couriers];
  if (order && !options.some((o) => o.id === order.carrier)) {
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
