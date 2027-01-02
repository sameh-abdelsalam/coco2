import { lazy } from 'react';
import { Navigate } from 'react-router-dom';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { pageAllowed } from '@/components/app-sidebar';
import { canEdit } from '@/lib/permissions';
const OrdersManagementPage = lazy(() => import('@/components/orders/OrdersManagementPage').then((m) => ({ default: m.OrdersManagementPage })));
const CreateOrderPage = lazy(() => import('@/components/orders/CreateOrderPage').then((m) => ({ default: m.CreateOrderPage })));
const OrderDetailsPage = lazy(() => import('@/components/orders/OrderDetailsPage').then((m) => ({ default: m.OrderDetailsPage })));
const ProductDetailsPage = lazy(() => import('@/components/products/ProductDetailsPage').then((m) => ({ default: m.ProductDetailsPage })));
const CustomerDetailsPage = lazy(() => import('@/components/customers/CustomerDetailsPage').then((m) => ({ default: m.CustomerDetailsPage })));
import { RecordGate } from '@/components/common/RecordGate';
import { ordersStore } from '@/lib/orders-store';
import { loadOrderRecord } from '@/lib/api/orders-api';
import { customersStore, remoteCustomers } from '@/lib/customers-store';
import { damagedStore, remoteDamaged } from '@/lib/damaged-store';
import { loadRecord } from '@/lib/api/records';

/** How each record page reads a record the dashboard has not read yet. */
const ORDER_GATE = { has: (id: string) => !!ordersStore.get(id), load: loadOrderRecord };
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
const TeamMemberPage = lazy(() => import('@/components/team/TeamMemberPage').then((m) => ({ default: m.TeamMemberPage })));
const ShippingAppSettingsPage = lazy(() => import('@/components/shipping/ShippingAppSettingsPage').then((m) => ({ default: m.ShippingAppSettingsPage })));
import type { AdsPageId } from '@/components/ads/AdsPage';
const StoreDesignPage = lazy(() => import('@/components/settings/StoreDesignPage').then((m) => ({ default: m.StoreDesignPage })));
const CreateLandingPage = lazy(() => import('@/components/landing/CreateLandingPage').then((m) => ({ default: m.CreateLandingPage })));
const AdsPage = lazy(() => import('@/components/ads/AdsPage').then((m) => ({ default: m.AdsPage })));
const MessagesPage = lazy(() => import('@/components/messages/MessagesPage').then((m) => ({ default: m.MessagesPage })));
const MetaReturnPage = lazy(() => import('@/components/channels/MetaReturnPage').then((m) => ({ default: m.MetaReturnPage })));
const AbandonedCartsPage = lazy(() => import('@/components/abandoned-carts/AbandonedCartsPage').then((m) => ({ default: m.AbandonedCartsPage })));
const SuspectOrdersPage = lazy(() => import('@/components/suspect-orders/SuspectOrdersPage').then((m) => ({ default: m.SuspectOrdersPage })));
const ReturnsManagementPage = lazy(() => import('@/components/returns/ReturnsManagementPage').then((m) => ({ default: m.ReturnsManagementPage })));
const DamagedManagementPage = lazy(() => import('@/components/damaged/DamagedManagementPage').then((m) => ({ default: m.DamagedManagementPage })));
const CreateDamagedPage = lazy(() => import('@/components/damaged/CreateDamagedPage').then((m) => ({ default: m.CreateDamagedPage })));
const CollectionsManagementPage = lazy(() => import('@/components/collections/CollectionsManagementPage').then((m) => ({ default: m.CollectionsManagementPage })));
const SettingsPage = lazy(() => import('@/components/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const NotificationsPage = lazy(() => import('@/components/notifications/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
import type { HomeSubTab } from '@/components/dashboard/HomePage';
const HomePage = lazy(() => import('@/components/dashboard/HomePage').then((m) => ({ default: m.HomePage })));
import { useCollection } from '@/lib/collection';
import { integrationsStore } from '@/lib/integrations-store';
import { useSectionTitle } from '@/hooks/use-section-title';
import { BUILT_PAGES, type PageMeta } from '@/lib/page-metadata';
import type { useActivePage } from '@/hooks/use-active-page';
import { NotBuiltPage } from './NotBuiltPage';

/** The open shipping company, named in the header. */
function MethodTitle({ id }: { id: string }) {
  const [apps] = useCollection(integrationsStore);
  const app = apps.find((a) => a.id === id);
  useSectionTitle(app?.name, app?.howItWorks);
  return null;
}

type ActivePage = ReturnType<typeof useActivePage>;

/** Shown only on the very first open, while that page's file arrives (see `page-files.ts`). */
export const PageLoading = () => (
  <div className="flex h-[30rem] items-center justify-center">
    <DotsSpinner className="text-[var(--c-brand)]" />
  </div>
);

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
  const { activePage: page, editId, detailsId, appId, tab } = route;

  if (!BUILT_PAGES.includes(page)) return <NotBuiltPage meta={meta} onNavigate={onNavigate} />;
  // A notice or a link opens the edit page; who may only look gets the record's own page.
  const [module, sub] = page.split('/');
  if (sub === 'edit' && ['orders', 'products', 'customers'].includes(module) && !canEdit(module) && pageAllowed(module)) return <Navigate to={`/${module}/${editId}`} replace />;
  // A page the member has no permission for never opens, even from a typed address; it says so
  // instead of silently showing home under the forbidden page's address and title.
  if (!pageAllowed(page))
    return (
      <div className="bg-[var(--c-surface)] rounded-surface border border-[var(--c-line)] shadow-xs p-8 text-center space-y-3" role="alert">
        <h2 className="text-base font-bold text-[var(--c-text)]">لا توجد صلاحية لفتح هذه الصفحة</h2>
        <p className="text-sm text-[var(--c-text-2)]">اطلب من مالك المتجر منح الصلاحية من «الفريق» في الإعدادات.</p>
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="motion-micro motion-press px-4 py-2 rounded-control text-xs font-bold bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] cursor-pointer"
        >
          العودة للرئيسية
        </button>
      </div>
    );

  switch (page) {
    case 'home':
      return <HomePage homeSubTab={homeSubTab} setHomeSubTab={setHomeSubTab} />;
    case 'notifications':
      return <NotificationsPage />;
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
      return <SettingsPage tab={tab} />;
    case 'design':
      return <StoreDesignPage tab={tab} />;
    case 'landing':
      return <Navigate to="/design/landing" replace />;
    case 'landing/new':
      return <CreateLandingPage />;
    case 'landing/edit':
      return <CreateLandingPage key={editId} editId={editId} />;
    case 'abandoned-carts':
      return <AbandonedCartsPage tab={tab} />;
    case 'suspect-orders':
      return <SuspectOrdersPage tab={tab} />;
    case 'ads/performance':
    case 'ads/links':
    case 'ads/events':
      return <AdsPage page={page.split('/')[1] as AdsPageId} />;
    case 'messages/channels':
      return <MetaReturnPage />;
    case 'messages':
    case 'messages/log':
      return <MessagesPage page={page} />;
    case 'shipping/new':
      return <ShippingAppSettingsPage />;
    case 'shipping/app':
      if (!appId) return <Navigate to="/settings/shipping" replace />;
      return (
        <>
          <MethodTitle id={appId} />
          <ShippingAppSettingsPage key={appId} appId={appId} />
        </>
      );
    default:
      return <NotBuiltPage meta={meta} onNavigate={onNavigate} />;
  }
}
