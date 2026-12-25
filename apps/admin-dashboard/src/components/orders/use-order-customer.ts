import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import type { FullOrder } from '@/types';
import { useCustomerOfPhone } from '@/components/customers/use-customer-of-phone';
import type { AdSourceId } from '@/lib/order-sources';
import { normalizePhone } from '@/lib/phone';

/** What a chat hands to a new order («إنشاء طلب» in «الرسائل»), through the route state. */
export type OrderFromChat = { phone: string; name: string; source: AdSourceId };

/** The customer step of the create and edit order page: its fields, filled from the order in edit mode. */
export function useOrderCustomer(existing: FullOrder | undefined) {
  const routeState = useLocation().state as { fromChat?: OrderFromChat } | null;
  const chat = existing ? undefined : routeState?.fromChat;
  const [phone, setPhone] = useState(existing?.customerPhone ?? (chat?.phone ? normalizePhone(chat.phone) : ''));
  const [hasWhatsApp, setHasWhatsApp] = useState(existing?.customerHasWhatsApp ?? true);
  const [name, setName] = useState(existing?.customerName ?? chat?.name ?? '');
  const [governorate, setGovernorate] = useState(existing?.customerGovernorate ?? existing?.customerCity ?? '');
  const [address, setAddress] = useState(existing?.customerAddress ?? '');
  // Area inside the governorate, when the chosen shipping method prices areas separately.
  const [area, setArea] = useState(existing?.customerArea ?? '');
  const [knownCustomer, setKnownCustomer] = useState(false);
  // A manual order has no ad tracking, so the user says which platform brought the customer.
  const [adSource, setAdSource] = useState<AdSourceId>(existing?.source ?? chat?.source ?? 'direct');

  // A mobile the user types is looked up on the server; the order's own number in edit mode is not.
  // A number brought from a chat is looked up too, so a known customer fills the rest.
  const [typedPhone, setTypedPhone] = useState(!!chat?.phone);
  const found = useCustomerOfPhone(typedPhone ? phone : undefined);

  /** A known mobile fills the empty fields once the server finds it; typing already done stays. */
  useEffect(() => {
    if (!found) return;
    // The name a chat brought is only WhatsApp's own; the store's saved name wins over it.
    setName((v) => (!v || v === chat?.name ? found.name : v));
    setHasWhatsApp(found.hasWhatsApp);
    setGovernorate((v) => v || found.governorate);
    setAddress((v) => v || found.address);
    setKnownCustomer(true);
  }, [found, chat?.name]);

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
