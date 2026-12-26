/**
 * Each page is its own file the browser loads when it opens (F07: the dashboard was one 1.5 MB file).
 * Once the first page is on screen, the rest load in the background, and hovering a menu item fetches
 * its page at once, so moving between pages never waits. The Suspense boundary sits in App, outside
 * the keyed page wrapper, and navigation runs as a transition: a page whose file is still on its way
 * keeps the previous page on screen. The dots show only on the very first open.
 */
const PAGE_FILES: Record<string, () => Promise<unknown>> = {
  home: () => import('@/components/dashboard/HomePage'),
  orders: () => import('@/components/orders/OrdersManagementPage'),
  products: () => import('@/components/products/ProductsManagementPage'),
  categories: () => import('@/components/categories/CategoriesManagementPage'),
  customers: () => import('@/components/customers/CustomersManagementPage'),
  discounts: () => import('@/components/discounts/DiscountsManagementPage'),
  team: () => import('@/components/team/TeamManagementPage'),
  payments: () => import('@/components/payments/PaymentAppsPage'),
  shipping: () => import('@/components/payments/PaymentAppsPage'),
  'abandoned-carts': () => import('@/components/abandoned-carts/AbandonedCartsPage'),
  'suspect-orders': () => import('@/components/suspect-orders/SuspectOrdersPage'),
  messages: () => import('@/components/messages/MessagesPage'),
  returns: () => import('@/components/returns/ReturnsManagementPage'),
  damaged: () => import('@/components/damaged/DamagedManagementPage'),
  collections: () => import('@/components/collections/CollectionsManagementPage'),
  notifications: () => import('@/components/notifications/NotificationsPage'),
  setup: () => import('@/components/setup/SetupPage'),
  settings: () => import('@/components/settings/SettingsPage'),
  ads: () => import('@/components/ads/AdsPage'),
  confirmation: () => import('@/components/confirmation/ConfirmationPage'),
  channels: () => import('@/components/channels/ChannelsPage'),
  design: () => import('@/components/settings/StoreDesignPage'),
  landing: () => import('@/components/landing/CreateLandingPage'),
};

/** Fetches one sidebar page's file now (menu hover or focus); a file already fetched costs nothing. */
export function preloadPage(id: string) {
  void PAGE_FILES[id.split('/')[0]]?.().catch(() => undefined);
}

let preloaded = false;
export function preloadPages() {
  if (preloaded) return;
  preloaded = true;
  const load = () => {
    for (const file of Object.values(PAGE_FILES)) void file().catch(() => undefined);
    void import('@/components/orders/CreateOrderPage');
    void import('@/components/orders/OrderDetailsPage');
    void import('@/components/products/ProductDetailsPage');
    void import('@/components/customers/CustomerDetailsPage');
    void import('@/components/products/CreateProductPage');
    void import('@/components/categories/CreateCategoryPage');
    void import('@/components/customers/CreateCustomerPage');
    void import('@/components/discounts/CreateDiscountPage');
    void import('@/components/team/TeamMemberPage');
    void import('@/components/payments/PaymentAppSettingsPage');
    void import('@/components/shipping/ShippingAppSettingsPage');
    void import('@/components/damaged/CreateDamagedPage');
  };
  // Soon after the first page is drawn, not after a long idle wait: a click a second later finds its file.
  const idle = (window as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
  if (idle) idle(load, { timeout: 300 });
  else window.setTimeout(load, 100);
}
