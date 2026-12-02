import { useEffect, useState } from 'react';
import type { FullOrder } from '@/types';
import { useCustomerOfPhone } from '@/components/customers/use-customer-of-phone';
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

  // A mobile the user types is looked up on the server; the order's own number in edit mode is not.
  const [typedPhone, setTypedPhone] = useState(false);
  const found = useCustomerOfPhone(typedPhone ? phone : undefined);

  /** A known mobile fills the rest once the server finds it. */
  useEffect(() => {
    if (!found) return;
    setName(found.name);
    setHasWhatsApp(found.hasWhatsApp);
    setGovernorate(found.governorate);
    setAddress(found.address);
    setArea('');
    setKnownCustomer(true);
  }, [found]);

  /** Changing the mobile away from a known customer clears their details. */
  const changePhone = (value: string) => {
    setPhone(value);
    setTypedPhone(true);
    if (knownCustomer) {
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
    phone,
    changePhone,
    hasWhatsApp,
    setHasWhatsApp,
    name,
    setName,
    governorate,
    changeGovernorate,
    address,
    setAddress,
    area,
    setArea,
    knownCustomer,
    adSource,
    setAdSource,
  };
}

export type OrderCustomer = ReturnType<typeof useOrderCustomer>;
