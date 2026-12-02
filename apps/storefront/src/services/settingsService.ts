// The store's own details from Settings in the koko dashboard (GET /storefront/config).

import { storeConfig } from '../koko/store-data';
import { latinDigits } from '../utils/latin-digits';

export interface WebsiteStoreSettings {
  brandName: string;
  brandTagline: string;
  logo: string;
  announcement: string;
  brandPhone: string;
  whatsapp: string;
  email: string;
  brandAddress: string;
  social: Record<string, string>;
  shippingPolicy: string;
  returnPolicy: string;
}

export function getLiveStoreSettings(): WebsiteStoreSettings {
  const s = storeConfig()?.store;
  return {
    brandName: s?.name || '',
    brandTagline: s?.bio || '',
    logo: s?.logo || '',
    announcement: s?.announcement || '',
    brandPhone: s?.phone || '',
    whatsapp: s?.whatsapp || '',
    email: s?.email || '',
    brandAddress: s?.address || '',
    social: s?.social || {},
    shippingPolicy: s?.shippingPolicy || '',
    returnPolicy: s?.returnPolicy || '',
  };
}

/** wa.me link for an Egyptian number written as 01xxxxxxxxx (or already with 20). */
export function whatsappLink(phone: string, text?: string): string {
  // Arabic-Indic digits pass the dashboard's check (it normalizes like phoneDigits), so they are
  // turned into English digits before the rest is dropped.
  const digits = latinDigits(phone).replace(/\D/g, '');
  const intl = digits.startsWith('20') ? digits : `2${digits}`;
  return `https://wa.me/${intl}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}
