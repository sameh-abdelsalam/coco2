// The store's own details from Settings in the coco dashboard (GET /storefront/config).

import { storeConfig } from '../coco/store-data';
import { normalizeEgyptianPhone, validateEgyptianPhone } from '../utils/validation';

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
  // Every shape the merchant may have saved (+20, 0020, no leading zero, Arabic-Indic digits)
  // becomes 01xxxxxxxxx first, then the country code replaces the zero.
  if (!validateEgyptianPhone(phone).isValid) return '';
  const digits = normalizeEgyptianPhone(phone);
  const intl = digits.startsWith('0') ? `20${digits.slice(1)}` : digits;
  return `https://wa.me/${intl}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}
