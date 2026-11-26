/**
 * Central Business ID Utility Module for Storefront Website.
 */

export function getWebsiteBusinessId(item: any, prefix: string = 'EGY-'): string {
  if (!item) return '—';

  if (typeof item.businessId === 'string' && item.businessId.trim()) {
    return item.businessId.trim();
  }

  if (typeof item.orderNumber === 'string' && item.orderNumber.startsWith('EGY-ORDER-')) {
    return item.orderNumber.trim();
  }

  if (typeof item.id === 'string' && item.id.startsWith(prefix)) {
    return item.id;
  }

  return '—';
}
