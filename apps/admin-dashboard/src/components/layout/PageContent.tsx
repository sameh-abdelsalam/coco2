import { pageAllowed } from '@/components/app-sidebar';
import { OrdersManagementPage } from '@/components/orders/OrdersManagementPage';
import { CreateOrderPage } from '@/components/orders/CreateOrderPage';
import { OrderDetailsPage } from '@/components/orders/OrderDetailsPage';
import { ProductDetailsPage } from '@/components/products/ProductDetailsPage';
import { CustomerDetailsPage } from '@/components/customers/CustomerDetailsPage';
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
import { ProductsManagementPage } from '@/components/products/ProductsManagementPage';
import { CreateProductPage } from '@/components/products/CreateProductPage';
import { CategoriesManagementPage } from '@/components/categories/CategoriesManagementPage';
import { CreateCategoryPage } from '@/components/categories/CreateCategoryPage';
import { CustomersManagementPage } from '@/components/customers/CustomersManagementPage';
import { CreateCustomerPage } from '@/components/customers/CreateCustomerPage';
import { DiscountsManagementPage } from '@/components/discounts/DiscountsManagementPage';
import { CreateDiscountPage } from '@/components/discounts/CreateDiscountPage';
import { TeamManagementPage } from '@/components/team/TeamManagementPage';
import { TeamMemberPage } from '@/components/team/TeamMemberPage';
import { PaymentAppsPage, ShippingAppsPage } from '@/components/payments/PaymentAppsPage';
import { PaymentAppSettingsPage } from '@/components/payments/PaymentAppSettingsPage';
import { ShippingAppSettingsPage } from '@/components/shipping/ShippingAppSettingsPage';
import { AbandonedCartsPage } from '@/components/abandoned-carts/AbandonedCartsPage';
import { ReturnsManagementPage } from '@/components/returns/ReturnsManagementPage';
import { DamagedManagementPage } from '@/components/damaged/DamagedManagementPage';
import { CreateDamagedPage } from '@/components/damaged/CreateDamagedPage';
import { CollectionsManagementPage } from '@/components/collections/CollectionsManagementPage';
import { SettingsPage } from '@/components/settings/SettingsPage';
import { HomePage, type HomeSubTab } from '@/components/dashboard/HomePage';
import { BUILT_PAGES, type PageMeta } from '@/lib/page-metadata';
import type { useActivePage } from '@/hooks/use-active-page';
import { NotBuiltPage } from './NotBuiltPage';

type ActivePage = ReturnType<typeof useActivePage>;

/**
 * Renders the screen of the current page id. Edit pages are keyed by the record id
 * so switching records remounts the form with fresh data.
 * To add a page: add its PAGE_METADATA entry, its id to BUILT_PAGES, and a line here.
 */
export function PageContent({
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
