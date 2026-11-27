import { useState } from 'react';
import type { FullOrder } from '@/types';
import { findKnownCustomer } from '@/lib/customers-store';
import type { AdSourceId } from '@/lib/order-sources';

/** The customer step of the create and edit order page: its fields, filled from the order in edit mode. */
export function useOrderCustomer(existing: FullOrder | undefined) {
  const [phone, setPhone] = useState(existing?.customerPhone ?? '');
  const [hasWhatsApp, setHasWhatsApp] = useState(existing?.customerHasWhatsApp ?? true);
  const [name, setName] = useState(existing?.customerName ?? '');
  const [governorate, setGovernorate] = useState(existing?.customerGovernorate ?? existing?.customerCity ?? '');
  const [address, setAddress] = useState(existing?.customerAddress ?? '');
  // Area inside the governorate, when the chosen shipping method prices areas separately.
  const [area, setArea] = useState(existing?.customerArea ?? '');
  const [knownCustomer, setKnownCustomer] = useState(false);
  // A manual order has no ad tracking, so the user says which platform brought the customer.
  const [adSource, setAdSource] = useState<AdSourceId>(existing?.source ?? 'direct');

  /** A known mobile fills the rest; changing it away from that customer clears their details. */
  const changePhone = (value: string) => {
    setPhone(value);
    const found = findKnownCustomer(value);
    if (found) {
      setName(found.name);
      setHasWhatsApp(found.hasWhatsApp);
      setGovernorate(found.governorate);
      setAddress(found.address);
      setArea('');
      setKnownCustomer(true);
    } else if (knownCustomer) {
      // The number no longer belongs to the customer who filled the form, so their details go too.
      setName('');
      setHasWhatsApp(true);
      setGovernorate('');
      setAddress('');
      setArea('');
      setKnownCustomer(false);
    }
  };

  const changeGovernorate = (value: string) => {
    setGovernorate(value);
    setArea('');
  };

  return {
    phone, changePhone,
    hasWhatsApp, setHasWhatsApp,
    name, setName,
    governorate, changeGovernorate,
    address, setAddress,
    area, setArea,
    knownCustomer,
    adSource, setAdSource,
  };
}

export type OrderCustomer = ReturnType<typeof useOrderCustomer>;
