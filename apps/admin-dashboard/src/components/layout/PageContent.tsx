import { Suspense, lazy } from 'react';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { pageAllowed } from '@/components/app-sidebar';
const OrdersManagementPage = lazy(() => import('@/components/orders/OrdersManagementPage').then((m) => ({ default: m.OrdersManagementPage })));
const CreateOrderPage = lazy(() => import('@/components/orders/CreateOrderPage').then((m) => ({ default: m.CreateOrderPage })));
const OrderDetailsPage = lazy(() => import('@/components/orders/OrderDetailsPage').then((m) => ({ default: m.OrderDetailsPage })));
const ProductDetailsPage = lazy(() => import('@/components/products/ProductDetailsPage').then((m) => ({ default: m.ProductDetailsPage })));
const CustomerDetailsPage = lazy(() => import('@/components/customers/CustomerDetailsPage').then((m) => ({ default: m.CustomerDetailsPage })));
import { RecordGate } from '@/components/common/RecordGate';
import { ordersStore } from '@/lib/orders-store';
import { refreshOrder } from '@/lib/api/orders-api';
import { customersStore, remoteCustomers } from '@/lib/customers-store';
import { damagedStore, remoteDamaged } from '@/lib/damaged-store';
import { loadRecord } from '@/lib/api/records';

/** How each record page reads a record the dashboard has not read yet. */
const ORDER_GATE = { has: (id: string) => !!ordersStore.get(id), load: refreshOrder };
const CUSTOMER_GATE = { has: (id: string) => !!customersStore.get(id), load: (id: string) => loadRecord(remoteCustomers, id) };
const DAMAGED_GATE = { has: (id: string) => !!damagedStore.get(id), load: (id: string) => loadRecord(remoteDamaged, id) };
const ProductsManagementPage = lazy(() => import('@/components/products/ProductsManagementPage').then((m) => ({ default: m.ProductsManagementPage })));
const CreateProductPage = lazy(() => import('@/components/products/CreateProductPage').then((m) => ({ default: m.CreateProductPage })));
const CategoriesManagementPage = lazy(() => import('@/components/categories/CategoriesManagementPage').then((m) => ({ default: m.CategoriesManagementPage })));
const CreateCategoryPage = lazy(() => import('@/components/categories/CreateCategoryPage').then((m) => ({ default: m.CreateCategoryPage })));
const CustomersManagementPage = lazy(() => import('@/components/customers/CustomersManagementPage').then((m) => ({ default: m.CustomersManagementPage })));
const CreateCustomerPage = lazy(() => import('@/components/customers/CreateCustomerPage').then((m) => ({ default: m.CreateCustomerPage })));
const DiscountsManagementPage = lazy(() => import('@/components/discounts/DiscountsManagementPage').then((m) => ({ default: m.DiscountsManagementPage })));
const CreateDiscountPage = lazy(() => import('@/components/discounts/CreateDiscountPage').then((m) => ({ default: m.CreateDiscountPage })));
const TeamManagementPage = lazy(() => import('@/components/team/TeamManagementPage').then((m) => ({ default: m.TeamManagementPage })));
const TeamMemberPage = lazy(() => import('@/components/team/TeamMemberPage').then((m) => ({ default: m.TeamMemberPage })));
const PaymentAppsPage = lazy(() => import('@/components/payments/PaymentAppsPage').then((m) => ({ default: m.PaymentAppsPage })));
const ShippingAppsPage = lazy(() => import('@/components/payments/PaymentAppsPage').then((m) => ({ default: m.ShippingAppsPage })));
const PaymentAppSettingsPage = lazy(() => import('@/components/payments/PaymentAppSettingsPage').then((m) => ({ default: m.PaymentAppSettingsPage })));
const ShippingAppSettingsPage = lazy(() => import('@/components/shipping/ShippingAppSettingsPage').then((m) => ({ default: m.ShippingAppSettingsPage })));
const AbandonedCartsPage = lazy(() => import('@/components/abandoned-carts/AbandonedCartsPage').then((m) => ({ default: m.AbandonedCartsPage })));
const ReturnsManagementPage = lazy(() => import('@/components/returns/ReturnsManagementPage').then((m) => ({ default: m.ReturnsManagementPage })));
const DamagedManagementPage = lazy(() => import('@/components/damaged/DamagedManagementPage').then((m) => ({ default: m.DamagedManagementPage })));
const CreateDamagedPage = lazy(() => import('@/components/damaged/CreateDamagedPage').then((m) => ({ default: m.CreateDamagedPage })));
const CollectionsManagementPage = lazy(() => import('@/components/collections/CollectionsManagementPage').then((m) => ({ default: m.CollectionsManagementPage })));
const SettingsPage = lazy(() => import('@/components/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));
import type { HomeSubTab } from '@/components/dashboard/HomePage';
const HomePage = lazy(() => import('@/components/dashboard/HomePage').then((m) => ({ default: m.HomePage })));
import { BUILT_PAGES, type PageMeta } from '@/lib/page-metadata';
import type { useActivePage } from '@/hooks/use-active-page';
import { NotBuiltPage } from './NotBuiltPage';

type ActivePage = ReturnType<typeof useActivePage>;

/**
 * Each page is its own file the browser loads when it opens (F07: the dashboard was one 1.5 MB file).
 * Once the first page is on screen, the rest load in the background, so moving between pages stays
 * instant; until a page arrives, its place keeps the dots at a steady height.
 */
let preloaded = false;
export function preloadPages() {
  if (preloaded) return;
  preloaded = true;
  const load = () => {
    void import('@/components/orders/OrdersManagementPage');
    void import('@/components/orders/CreateOrderPage');
    void import('@/components/orders/OrderDetailsPage');
    void import('@/components/products/ProductDetailsPage');
    void import('@/components/customers/CustomerDetailsPage');
    void import('@/components/products/ProductsManagementPage');
    void import('@/components/products/CreateProductPage');
    void import('@/components/categories/CategoriesManagementPage');
    void import('@/components/categories/CreateCategoryPage');
    void import('@/components/customers/CustomersManagementPage');
    void import('@/components/customers/CreateCustomerPage');
    void import('@/components/discounts/DiscountsManagementPage');
    void import('@/components/discounts/CreateDiscountPage');
    void import('@/components/team/TeamManagementPage');
    void import('@/components/team/TeamMemberPage');
    void import('@/components/payments/PaymentAppsPage');
    void import('@/components/payments/PaymentAppSettingsPage');
    void import('@/components/shipping/ShippingAppSettingsPage');
    void import('@/components/abandoned-carts/AbandonedCartsPage');
    void import('@/components/returns/ReturnsManagementPage');
    void import('@/components/damaged/DamagedManagementPage');
    void import('@/components/damaged/CreateDamagedPage');
    void import('@/components/collections/CollectionsManagementPage');
    void import('@/components/settings/SettingsPage');
    void import('@/components/dashboard/HomePage');
  };
  const idle = (window as { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback;
  if (idle) idle(load);
  else window.setTimeout(load, 1500);
}

const PageLoading = () => (
  <div className="flex h-[30rem] items-center justify-center">
    <DotsSpinner className="text-[#0F9D58]" />
  </div>
);

/**
 * Renders the screen of the current page id. Edit pages are keyed by the record id
 * so switching records remounts the form with fresh data.
 * To add a page: add its PAGE_METADATA entry, its id to BUILT_PAGES, and a line here.
 */
export function PageContent(props: Parameters<typeof PageSwitch>[0]) {
  return (
    <Suspense fallback={<PageLoading />}>
      <PageSwitch {...props} />
    </Suspense>
  );
}

function PageSwitch({
  route,
  meta,
  onNavigate,
  homeSubTab,
  setHomeSubTab,
}: {
  route: ActivePage;
  meta: PageMeta;
  onNavigate: (pageId: string) => void;
  homeSubTab: HomeSubTab;
  setHomeSubTab: (tab: HomeSubTab) => void;
}) {
  const { activePage: page, editId, detailsId, appId, settingsTab } = route;

  if (!BUILT_PAGES.includes(page)) return <NotBuiltPage meta={meta} onNavigate={onNavigate} />;
  // A page the member has no permission for never opens, even from a typed address: home instead.
  if (!pageAllowed(page)) return <HomePage homeSubTab={homeSubTab} setHomeSubTab={setHomeSubTab} />;

  switch (page) {
    case 'home':
      return <HomePage homeSubTab={homeSubTab} setHomeSubTab={setHomeSubTab} />;
    case 'orders':
      return <OrdersManagementPage />;
    case 'orders/new':
      return <CreateOrderPage />;
    case 'orders/details':
      return (
        <RecordGate key={detailsId} id={detailsId} {...ORDER_GATE}>
          <OrderDetailsPage orderId={detailsId} />
        </RecordGate>
      );
    case 'products/details':
      return <ProductDetailsPage key={detailsId} productId={detailsId} />;
    case 'customers/details':
      return (
        <RecordGate key={detailsId} id={detailsId} {...CUSTOMER_GATE}>
          <CustomerDetailsPage customerId={detailsId} />
        </RecordGate>
      );
    case 'orders/edit':
      return (
        <RecordGate key={editId} id={editId} {...ORDER_GATE}>
          <CreateOrderPage editId={editId} />
        </RecordGate>
      );
    case 'products':
      return <ProductsManagementPage />;
    case 'products/new':
      return <CreateProductPage />;
    case 'products/edit':
      return <CreateProductPage key={editId} editId={editId} />;
    case 'categories':
      return <CategoriesManagementPage />;
    case 'categories/new':
      return <CreateCategoryPage />;
    case 'categories/edit':
      return <CreateCategoryPage key={editId} editId={editId} />;
    case 'customers':
      return <CustomersManagementPage />;
    case 'customers/new':
      return <CreateCustomerPage />;
    case 'customers/edit':
      return (
        <RecordGate key={editId} id={editId} {...CUSTOMER_GATE}>
          <CreateCustomerPage editId={editId} />
        </RecordGate>
      );
    case 'discounts':
      return <DiscountsManagementPage />;
    case 'discounts/new':
      return <CreateDiscountPage />;
    case 'discounts/edit':
      return <CreateDiscountPage key={editId} editId={editId} />;
    case 'team':
      return <TeamManagementPage />;
    case 'team/new':
      return <TeamMemberPage />;
    case 'team/edit':
      return <TeamMemberPage key={editId} editId={editId} />;
    case 'returns':
      return <ReturnsManagementPage />;
    case 'damaged':
      return <DamagedManagementPage />;
    case 'damaged/new':
      return <CreateDamagedPage />;
    case 'damaged/edit':
      return (
        <RecordGate key={editId} id={editId} {...DAMAGED_GATE}>
          <CreateDamagedPage editId={editId} />
        </RecordGate>
      );
    case 'collections':
      return <CollectionsManagementPage />;
    case 'settings':
      return <SettingsPage tab={settingsTab} />;
    case 'abandoned-carts':
      return <AbandonedCartsPage />;
    case 'payments':
      return <PaymentAppsPage />;
    case 'payments/app':
      return appId ? <PaymentAppSettingsPage key={appId} appId={appId} /> : null;
    case 'shipping':
      return <ShippingAppsPage />;
    case 'shipping/app':
      return appId ? <ShippingAppSettingsPage key={appId} appId={appId} /> : null;
    default:
      return null;
  }
}
