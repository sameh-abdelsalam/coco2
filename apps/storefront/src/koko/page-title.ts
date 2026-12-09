// The browser tab title of every store page: "<page> | <store name>", and the store name alone on the home page.

import { apiCategories, apiProducts, storeConfig } from './store-data';

export type StoreView = 'home' | 'cart' | 'checkout' | 'categories' | 'category_products' | 'product_details' | 'order_success' | 'not_found' | 'landing' | 'search';

const VIEW_TITLES: Record<StoreView, string> = {
  home: '',
  cart: 'سلة المشتريات',
  checkout: 'إتمام الطلب',
  categories: 'المنتجات',
  category_products: 'المنتجات',
  product_details: 'المنتج',
  order_success: 'تتبع الطلب',
  not_found: 'الصفحة غير موجودة',
  landing: '', // the landing page sets its own title
  search: 'البحث',
};

const byIdOrSlug = <T extends { id: string; slug?: string; name: string }>(list: T[], key: string | null) =>
  key ? list.find((item) => item.id === key || item.slug === key)?.name : undefined;

export function storePageTitle(view: StoreView, productId: string | null, categoryId: string | null, orderNumber = ''): string {
  const store = storeConfig()?.store.name || 'المتجر';
  const page =
    (view === 'product_details' && byIdOrSlug(apiProducts(), productId)) ||
    (view === 'category_products' && byIdOrSlug(apiCategories(), categoryId)) ||
    // A placed order's page names the order; the empty tracking page stays «تتبع الطلب» (review H-15).
    (view === 'order_success' && orderNumber && `طلب ${orderNumber}`) ||
    VIEW_TITLES[view];
  return page ? `${page} | ${store}` : store;
}
