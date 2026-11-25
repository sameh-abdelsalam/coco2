import { useState, useMemo } from 'react';
import { SiWhatsapp } from 'react-icons/si';
import { useLocation, useNavigate } from 'react-router-dom';
import { AppSidebar } from '@/components/app-sidebar';
import {
  SidebarProvider,
  SidebarInset,
  SidebarTrigger,
} from '@/components/ui/sidebar';
import { Separator } from '@/components/ui/separator';
import { OverviewMetrics } from '@/components/dashboard/OverviewMetrics';
import { LiveOrdersFeed } from '@/components/dashboard/LiveOrdersFeed';
import { WhatsAppConfirmModal } from '@/components/orders/WhatsAppConfirmModal';
import { AdTrackingCard } from '@/components/marketing/AdTrackingCard';
import { ShippingCarriersModal } from '@/components/shipping/ShippingCarriersModal';
import { OrdersManagementPage } from '@/components/orders/OrdersManagementPage';
import { CreateOrderPage } from '@/components/orders/CreateOrderPage';
import { ProductsManagementPage } from '@/components/products/ProductsManagementPage';
import { CreateProductPage } from '@/components/products/CreateProductPage';
import { CategoriesManagementPage } from '@/components/categories/CategoriesManagementPage';
import { CreateCategoryPage } from '@/components/categories/CreateCategoryPage';
import { CustomersManagementPage } from '@/components/customers/CustomersManagementPage';
import { CreateCustomerPage } from '@/components/customers/CreateCustomerPage';
import { DiscountsManagementPage } from '@/components/discounts/DiscountsManagementPage';
import { CreateDiscountPage } from '@/components/discounts/CreateDiscountPage';
import { PaymentAppsPage, ShippingAppsPage } from '@/components/payments/PaymentAppsPage';
import { ShippingAppSettingsPage } from '@/components/shipping/ShippingAppSettingsPage';
import { AbandonedCartsPage } from '@/components/abandoned-carts/AbandonedCartsPage';
import { ReturnsManagementPage } from '@/components/returns/ReturnsManagementPage';
import { CreateReturnPage } from '@/components/returns/CreateReturnPage';
import { DamagedManagementPage } from '@/components/damaged/DamagedManagementPage';
import { CreateDamagedPage } from '@/components/damaged/CreateDamagedPage';
import { CollectionsManagementPage } from '@/components/collections/CollectionsManagementPage';
import { SettingsPage } from '@/components/settings/SettingsPage';
import { PaymentAppSettingsPage } from '@/components/payments/PaymentAppSettingsPage';
import { ScrollToTop } from '@/components/common/ScrollToTop';
import type { MetricCard, LiveOrder } from '@/types';
import {
  Bell,
  Truck,
  Package,
  Share2,
  ArrowUpRight,
  Search,
  Layers,
  ArrowRight,
} from 'lucide-react';

const PAGE_METADATA: Record<string, { title: string; description: string; backTo?: string }> = {
  returns: {
    title: 'إدارة المرتجعات',
    description: 'حالات رفض الاستلام والمرتجع والاستبدال المسجّلة من صفحة الطلبات، بتكلفة الشحن وفلوس العملاء.',
  },
  'returns/new': {
    title: 'تسجيل رفض أو مرتجع أو استبدال',
    description: 'اختر الطلب والقطع، وتُحسب تكلفة الشحن وفلوس العميل تلقائيًا.',
    backTo: 'returns',
  },
  'returns/edit': {
    title: 'تعديل حالة المرتجع',
    description: 'عدّل القطع والشحن وفلوس العميل، ثم احفظ التعديلات.',
    backTo: 'returns',
  },
  damaged: {
    title: 'إدارة التوالف',
    description: 'القطع التالفة من المرتجعات والشحن والمخزن، وخسارتها وما حدث لها.',
  },
  'damaged/new': {
    title: 'تسجيل تالف',
    description: 'سجّل قطعًا تالفة من المخزن أو الشحن.',
    backTo: 'damaged',
  },
  'damaged/edit': {
    title: 'تعديل التالف',
    description: 'عدّل بيانات القطع التالفة وحالتها.',
    backTo: 'damaged',
  },
  settings: {
    title: 'الإعدادات',
    description: 'إعدادات المتجر وستايله وتتبع الإعلانات وتأكيد الطلبات.',
  },
  collections: {
    title: 'إدارة التحصيلات',
    description: 'أموال طلبات الدفع عند الاستلام لدى شركات الشحن والمناديب حتى توريدها لك.',
  },
  'shipping/app': {
    title: 'إعدادات طريقة الشحن',
    description: 'اضبط طريقة الشحن وحدد هل تُستخدم لشحن الطلبات الجديدة.',
    backTo: 'shipping',
  },
  'payments/app': {
    title: 'إعدادات طريقة الدفع',
    description: 'اضبط طريقة الدفع وحدد هل تظهر لعملائك في صفحة الدفع.',
    backTo: 'payments',
  },
  'customers/new': {
    title: 'إضافة عميل',
    description: 'أدخل بيانات تواصل العميل وعنوانه.',
    backTo: 'customers',
  },
  'customers/edit': {
    title: 'تعديل العميل',
    description: 'عدّل بيانات تواصل العميل وعنوانه، ثم احفظ التعديلات.',
    backTo: 'customers',
  },
  'discounts/new': {
    title: 'إضافة كود خصم',
    description: 'يكتب العميل الكود في صفحة إتمام الطلب، ويُخصم من سعر المنتجات.',
    backTo: 'discounts',
  },
  'discounts/edit': {
    title: 'تعديل كود الخصم',
    description: 'عدّل قيمة الخصم وشروطه ومدته، ثم احفظ التعديلات.',
    backTo: 'discounts',
  },
  'categories/new': {
    title: 'إضافة فئة',
    description: 'أدخل اسم الفئة ورابطها وصورتها، وحدد هل تظهر في المتجر.',
    backTo: 'categories',
  },
  'categories/edit': {
    title: 'تعديل الفئة',
    description: 'عدّل بيانات الفئة. تغيير الاسم ينقل منتجاتها إلى الاسم الجديد.',
    backTo: 'categories',
  },
  'products/edit': {
    title: 'تعديل المنتج',
    description: 'عدّل بيانات المنتج وصوره ومتغيراته، ثم احفظ التعديلات.',
    backTo: 'products',
  },
  'orders/edit': {
    title: 'تعديل الطلب',
    description: 'عدّل بيانات العميل والمنتجات والدفع، ثم راجع الحساب واحفظ التعديلات.',
    backTo: 'orders',
  },
  'products/new': {
    title: 'إضافة منتج',
    description: 'أدخل بيانات المنتج ومتغيراته بأسعارها ومخزونها، ثم احفظ المنتج.',
    backTo: 'products',
  },
  'orders/new': {
    title: 'إنشاء طلب',
    description: 'أدخل بيانات العميل والمنتجات والدفع، ثم راجع الحساب واحفظ الطلب.',
    backTo: 'orders',
  },
  home: {
    title: 'الصفحة الرئيسية',
    description: 'متابعة التدفق اللحظي للطلبات، تأكيدات الواتساب، ومعدل التنفيذ والشحن.',
  },
  orders: {
    title: 'إدارة الطلبات',
    description: 'متابعة وتأكيد كافة الطلبات، مصادر الحملات الإعلانية، ونسب الاستلام وبوالص الشحن.',
  },
  'abandoned-carts': {
    title: 'السلات المتروكة',
    description: 'تابع السلات التي لم تكتمل، واسترجعها برسائل واتساب تلقائية.',
  },
  products: {
    title: 'إدارة المنتجات',
    description: 'متابعة المخزون، الأسعار، والمتغيرات في كافة المستودعات.',
  },
  categories: {
    title: 'إدارة الفئات',
    description: 'تنظيم تصنيفات الكتالوج والأقسام الرئيسية والفرعية.',
  },
  customers: {
    title: 'إدارة العملاء',
    description: 'بيانات العملاء، القيمة الدائمة للعميل، وسجل المشتريات التراكمي.',
  },
  discounts: {
    title: 'أكواد الخصم',
    description: 'إنشاء حملات الخصم، الكوبونات الترويجية، والعروض التنافسية.',
  },
  payments: {
    title: 'إدارة الدفع',
    description: 'ثبّت طرق الدفع التي تريدها لمتجرك، ثم اضبط إعدادات كل طريقة.',
  },
  shipping: {
    title: 'إدارة الشحن',
    description: 'ثبّت طريقة الشحن التي تناسبك: مناديبك، أو شركة خاصة، أو شركة شحن مربوطة.',
  },
};

const INITIAL_METRICS: MetricCard[] = [
  {
    title: 'إجمالي المبيعات (GMV)',
    value: '1,428,950 ج.م',
    change: '+18.4%',
    isPositive: true,
    timeframe: 'أمس',
  },
  {
    title: 'عدد الطلبات اليومية',
    value: '4,289 طلب',
    change: '+12.1%',
    isPositive: true,
    timeframe: 'أمس',
  },
  {
    title: 'المتسوقون النشطون',
    value: '18,420 متسوق',
    change: '+32.8%',
    isPositive: true,
    timeframe: 'الساعة السابقة',
  },
  {
    title: 'معدل التحويل الفعلي',
    value: '4.82%',
    change: '+0.6%',
    isPositive: true,
    timeframe: 'الأسبوع الماضي',
  },
];

const INITIAL_ORDERS: LiveOrder[] = [
  {
    id: 'ord_101',
    orderNumber: '#ORD-98241',
    customerName: 'طارق عبد الله',
    customerEmail: 'tariq@example.com',
    total: 850,
    currency: 'ج.م',
    itemsCount: 3,
    status: 'pending',
    paymentStatus: 'pending',
    createdAt: 'منذ دقيقة واحدة',
  },
  {
    id: 'ord_102',
    orderNumber: '#ORD-98242',
    customerName: 'منى القحطاني',
    customerEmail: 'mona@example.com',
    total: 2150,
    currency: 'ج.م',
    itemsCount: 1,
    status: 'processing',
    paymentStatus: 'paid',
    createdAt: 'منذ 3 دقائق',
  },
  {
    id: 'ord_103',
    orderNumber: '#ORD-98243',
    customerName: 'كريم محمود',
    customerEmail: 'karim@example.com',
    total: 420,
    currency: 'ج.م',
    itemsCount: 2,
    status: 'completed',
    paymentStatus: 'paid',
    createdAt: 'منذ 5 دقائق',
  },
];

/** Pages that have a real screen; every other route shows the placeholder card. */
const BUILT_PAGES = ['home', 'orders', 'orders/new', 'orders/edit', 'products', 'products/new', 'products/edit', 'categories', 'categories/new', 'categories/edit', 'customers', 'customers/new', 'customers/edit', 'discounts', 'discounts/new', 'discounts/edit', 'payments', 'payments/app', 'abandoned-carts', 'shipping', 'shipping/app', 'returns', 'returns/new', 'returns/edit', 'damaged', 'damaged/new', 'damaged/edit', 'collections', 'settings'];

export function App() {
  const location = useLocation();
  const navigate = useNavigate();

  const [metrics] = useState<MetricCard[]>(INITIAL_METRICS);
  const [orders] = useState<LiveOrder[]>(INITIAL_ORDERS);
  const [searchTerm, setSearchTerm] = useState('');
  const [isWhatsAppModalOpen, setIsWhatsAppModalOpen] = useState(false);
  const [isShippingModalOpen, setIsShippingModalOpen] = useState(false);
  const [selectedOrderForWhatsApp, setSelectedOrderForWhatsApp] = useState<LiveOrder | null>(null);

  // Edit pages: /orders/<id>/edit, /products/<id>/edit, /categories/<id>/edit
  const editMatch = location.pathname.match(/^\/(orders|products|categories|customers|discounts|returns|damaged)\/([^/]+)\/edit\/?$/);
  const editId = editMatch?.[2];
  // App settings pages: /payments/<app-id>, /shipping/<app-id>
  const appMatch = location.pathname.match(/^\/(payments|shipping)\/([^/]+)\/?$/);
  const appId = appMatch?.[2];
  // Settings tabs: /settings/<tab>
  const settingsMatch = location.pathname.match(/^\/settings(?:\/([^/]+))?\/?$/);

  // Derive active tab / page from current URL pathname
  const activePage = useMemo(() => {
    if (editMatch) return `${editMatch[1]}/edit`;
    if (appMatch) return `${appMatch[1]}/app`;
    if (settingsMatch) return 'settings';
    const path = location.pathname.replace(/^\//, '');
    if (!path || path === 'dashboard' || path === 'home') return 'home';
    if (PAGE_METADATA[path]) return path;
    const trimmed = path.replace(/\/$/, '');
    if (PAGE_METADATA[trimmed]) return trimmed;
    return 'home';
  }, [location.pathname]);

  // Secondary sub-tab state inside Overview page
  const [homeSubTab, setHomeSubTab] = useState<'overview' | 'tracking' | 'shipping'>('overview');

  const handleNavigate = (pageId: string) => {
    if (pageId === 'home') {
      navigate('/');
    } else {
      navigate(`/${pageId}`);
    }
  };

  const handleOpenWhatsApp = (order?: LiveOrder) => {
    setSelectedOrderForWhatsApp(order || orders[0]);
    setIsWhatsAppModalOpen(true);
  };

  const currentMeta = PAGE_METADATA[activePage] || PAGE_METADATA.home;

  return (
    <SidebarProvider defaultOpen={true}>
      {/* Global Page Scroll Reset: ensures every route navigation starts at the top */}
      <ScrollToTop />

      {/* 1. AppSidebar on the RIGHT */}
      <AppSidebar activeId={activePage.split('/')[0]} onNavigateTab={handleNavigate} />

      {/* 2. Main Content Canvas: Solid Page Background (#E9EDF2) */}
      <SidebarInset className="bg-[#E9EDF2] flex flex-col flex-1 min-w-0 font-['flat-jooza']">
        {/* Natural Docked Header: Parallel to SidebarHeader (h-16, border-b border-[#C5CED9]) */}
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[#C5CED9] bg-white px-3 sm:px-4">
          {/* Right Section: Sidebar Trigger + Active Page Title & Short Description */}
          <div className="flex items-center gap-3 min-w-0">
            {currentMeta.backTo && (
              <button
                type="button"
                onClick={() => handleNavigate(currentMeta.backTo!)}
                aria-label="العودة"
                title="العودة"
                className="motion-micro motion-press w-9 h-9 shrink-0 rounded-icon border border-[#C5CED9] bg-white hover:bg-[#F1F4F7] text-[#17212F] flex items-center justify-center cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
            <SidebarTrigger className="-mr-1 text-[#17212F] hover:text-black hover:bg-[#E5F5EB] rounded-control" />
            <Separator orientation="vertical" className="h-6 bg-[#C5CED9]" />
            <div className="flex flex-col justify-center text-right">
              <h1 className="text-sm sm:text-base font-bold text-[#17212F] leading-tight font-['flat-jooza']">
                {currentMeta.title}
              </h1>
              <p className="text-[11px] text-[#526174] leading-tight truncate max-w-[220px] lg:max-w-md hidden md:block mt-0.5">
                {currentMeta.description}
              </p>
            </div>
          </div>

          {/* Left Section: Merchant Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Global search: fixed next to notifications on every page */}
            <div className="relative w-44 sm:w-64 lg:w-80">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#68778A]" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="ابحث عن طلب أو عميل أو منتج"
                aria-label="البحث العام"
                className="motion-micro w-full h-9 pr-9 pl-3 rounded-container bg-white border border-[#C5CED9] text-xs text-[#17212F] placeholder:text-[#68778A] focus:border-[#00A844] focus:ring-1 focus:ring-[#00A844] focus:outline-none"
              />
            </div>
            <button
              aria-label="التنبيهات"
              className="p-2 text-[#17212F] hover:text-black bg-white hover:bg-[#F1F4F7] rounded-icon transition border border-[#C5CED9] shadow-2xs cursor-pointer"
            >
              <Bell className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Natural Content Area: Compact Gaps & Full Width Utilization */}
        <div key={activePage} className="motion-page flex-1 px-1.5 sm:px-2 py-3 space-y-3">
          {/* ================= PAGE: ORDERS ================= */}
          {activePage === 'orders' && (
            <OrdersManagementPage />
          )}

          {/* ================= PAGE: CREATE ORDER ================= */}
          {activePage === 'orders/new' && <CreateOrderPage />}

          {/* ================= PAGE: PRODUCTS ================= */}
          {activePage === 'products' && <ProductsManagementPage />}
          {activePage === 'products/new' && <CreateProductPage />}
          {activePage === 'products/edit' && <CreateProductPage key={editId} editId={editId} />}
          {activePage === 'orders/edit' && <CreateOrderPage key={editId} editId={editId} />}

          {/* ================= PAGE: CATEGORIES ================= */}
          {activePage === 'categories' && <CategoriesManagementPage />}
          {activePage === 'categories/new' && <CreateCategoryPage />}
          {activePage === 'categories/edit' && <CreateCategoryPage key={editId} editId={editId} />}

          {/* ================= PAGE: CUSTOMERS ================= */}
          {activePage === 'customers' && <CustomersManagementPage />}
          {activePage === 'customers/new' && <CreateCustomerPage />}
          {activePage === 'customers/edit' && <CreateCustomerPage key={editId} editId={editId} />}

          {/* ================= PAGE: DISCOUNT CODES ================= */}
          {activePage === 'discounts' && <DiscountsManagementPage />}
          {activePage === 'discounts/new' && <CreateDiscountPage />}
          {activePage === 'discounts/edit' && <CreateDiscountPage key={editId} editId={editId} />}

          {/* ================= PAGE: RETURNS, DAMAGED GOODS, COLLECTIONS ================= */}
          {activePage === 'returns' && <ReturnsManagementPage />}
          {activePage === 'returns/new' && <CreateReturnPage key={location.search} />}
          {activePage === 'returns/edit' && <CreateReturnPage key={editId} editId={editId} />}
          {activePage === 'damaged' && <DamagedManagementPage />}
          {activePage === 'damaged/new' && <CreateDamagedPage />}
          {activePage === 'damaged/edit' && <CreateDamagedPage key={editId} editId={editId} />}
          {activePage === 'collections' && <CollectionsManagementPage />}
          {activePage === 'settings' && <SettingsPage tab={settingsMatch?.[1]} />}

          {/* ================= PAGE: ABANDONED CARTS ================= */}
          {activePage === 'abandoned-carts' && <AbandonedCartsPage />}

          {/* ================= PAGE: PAYMENTS (app store) ================= */}
          {activePage === 'payments' && <PaymentAppsPage />}
          {activePage === 'payments/app' && appId && <PaymentAppSettingsPage key={appId} appId={appId} />}

          {/* ================= PAGE: SHIPPING (app store) ================= */}
          {activePage === 'shipping' && <ShippingAppsPage />}
          {activePage === 'shipping/app' && appId && <ShippingAppSettingsPage key={appId} appId={appId} />}

          {/* ================= PAGE: HOME / OVERVIEW ================= */}
          {activePage === 'home' && (
            <>
              {/* Quick Sub-tab selector in Crisp Pure White */}
              <div className="flex items-center justify-between gap-3 bg-white p-2 rounded-surface border border-[#C5CED9] shadow-xs overflow-x-auto">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setHomeSubTab('overview')}
                    className={`px-4 py-2 rounded-control text-xs font-bold transition flex items-center gap-2 cursor-pointer font-['flat-jooza'] ${
                      homeSubTab === 'overview'
                        ? 'bg-[#00A844] text-white shadow-xs'
                        : 'text-[#526174] hover:bg-[#E5F5EB] hover:text-[#007E33]'
                    }`}
                  >
                    <Package className="w-4 h-4" />
                    <span>النظرة العامة والطلبات</span>
                  </button>

                  <button
                    onClick={() => setHomeSubTab('tracking')}
                    className={`px-4 py-2 rounded-control text-xs font-bold transition flex items-center gap-2 cursor-pointer font-['flat-jooza'] ${
                      homeSubTab === 'tracking'
                        ? 'bg-[#00A844] text-white shadow-xs'
                        : 'text-[#526174] hover:bg-[#E5F5EB] hover:text-[#007E33]'
                    }`}
                  >
                    <Share2 className="w-4 h-4" />
                    <span>تتبع الإعلانات وال CAPI</span>
                  </button>

                  <button
                    onClick={() => setHomeSubTab('shipping')}
                    className={`px-4 py-2 rounded-control text-xs font-bold transition flex items-center gap-2 cursor-pointer font-['flat-jooza'] ${
                      homeSubTab === 'shipping'
                        ? 'bg-[#00A844] text-white shadow-xs'
                        : 'text-[#526174] hover:bg-[#E5F5EB] hover:text-[#007E33]'
                    }`}
                  >
                    <Truck className="w-4 h-4" />
                    <span>شركات الشحن والبوالص</span>
                  </button>
                </div>

                <div className="hidden sm:flex items-center gap-2 px-3 py-1 rounded-control bg-[#F1F4F7] border border-[#C5CED9] text-[11px] text-[#526174]">
                  <span>المتجر:</span>
                  <span className="font-bold text-[#17212F]">متجر النور للأزياء</span>
                </div>
              </div>

              {/* Sub-tab 1: Overview */}
              {homeSubTab === 'overview' && (
                <div className="space-y-5">
                  {/* Bento Grid: Clean White Cards with Lime Accents on Mint Canvas */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                    {/* Main Bento Card: WhatsApp Confirmations & Fulfillment Speed */}
                    <div className="lg:col-span-2 bg-white rounded-surface p-6 sm:p-7 border border-[#DCE8DF] shadow-xs flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between">
                          <div className="inline-flex items-center bg-[#EBF7EE] text-[#007E33] border border-[#BCE4C7] px-3.5 py-1.5 rounded-full text-xs font-bold font-['flat-jooza']">
                            <span>منظومة الشحن والتأكيدات</span>
                          </div>
                          <span className="text-[11px] font-bold text-[#007E33] bg-[#EBF7EE] border border-[#BCE4C7] px-2.5 py-0.5 rounded-full">
                            جاهز للتشغيل
                          </span>
                        </div>

                        <h2 className="text-xl sm:text-2xl font-bold text-slate-950 font-['flat-jooza'] mt-4">
                          تأكيد وشحن الطلبات عبر الواتساب والشركات
                        </h2>
                        <p className="text-xs sm:text-sm text-slate-600 mt-2 leading-relaxed max-w-xl">
                          إرسال رسائل تأكيد فورية بنقرة واحدة عبر WhatsApp Cloud API مع ربط مباشر بشركات الشحن (بوسطة وأرامكس) لتقليل ارتجاع الطلبات.
                        </p>
                      </div>

                      {/* 3 Metric Pills inside the card */}
                      <div className="grid grid-cols-3 gap-3 my-5 pt-4 border-t border-slate-100">
                        <div className="bg-[#FAFCFA] border border-[#EAF0EC] p-3.5 rounded-container">
                          <span className="text-[11px] text-slate-500 font-medium block">طلبات تحت التأكيد</span>
                          <span className="text-xl font-bold text-slate-900 mt-1 block">384 طلب</span>
                        </div>
                        <div className="bg-[#FAFCFA] border border-[#EAF0EC] p-3.5 rounded-container">
                          <span className="text-[11px] text-slate-500 font-medium block">تأكيدات الواتساب</span>
                          <span className="text-xl font-bold text-[#00A844] mt-1 block">99.4%</span>
                        </div>
                        <div className="bg-[#FAFCFA] border border-[#EAF0EC] p-3.5 rounded-container">
                          <span className="text-[11px] text-slate-500 font-medium block">تم شحنه اليوم</span>
                          <span className="text-xl font-bold text-slate-900 mt-1 block">1,240 شحنة</span>
                        </div>
                      </div>

                      {/* Quick Action Buttons */}
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          onClick={() => handleOpenWhatsApp()}
                          className="bg-[#00A844] hover:bg-[#008F3A] text-white text-xs font-bold px-5 py-3 rounded-control transition shadow-md shadow-[#00A844]/25 flex items-center gap-2 font-['flat-jooza'] cursor-pointer"
                        >
                          <SiWhatsapp className="w-4 h-4" />
                          <span>إرسال تأكيد واتساب للطلبات الجديدة</span>
                        </button>

                        <button
                          onClick={() => setIsShippingModalOpen(true)}
                          className="bg-[#FAFCFA] hover:bg-slate-100 text-slate-700 border border-[#DCE8DF] text-xs font-bold px-5 py-3 rounded-control transition flex items-center gap-2 font-['flat-jooza'] cursor-pointer"
                        >
                          <Truck className="w-4 h-4 text-[#00A844]" />
                          <span>توليد بوالص الشحن (Bulk AWB)</span>
                        </button>
                      </div>
                    </div>

                    {/* Secondary Bento Card: Multi-Carrier Shipping Integrations */}
                    <div className="bg-white rounded-surface p-6 sm:p-7 border border-[#DCE8DF] shadow-xs flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-900 font-['flat-jooza']">
                            شركات الشحن المربوطة
                          </span>
                          <div className="w-8 h-8 rounded-icon bg-[#EBF7EE] flex items-center justify-center text-[#00A844]">
                            <Truck className="w-4 h-4" />
                          </div>
                        </div>
                        <p className="text-[11px] text-slate-600 mt-1">
                          ربط آلي للبوالص وتتبع الشحنات
                        </p>
                      </div>

                      <div className="space-y-3 my-4">
                        <div className="flex items-center justify-between p-3 rounded-container bg-[#FAFCFA] border border-slate-100">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-icon bg-[#EBF7EE] flex items-center justify-center text-[#00A844]">
                              <Package className="w-4 h-4" />
                            </div>
                            <div>
                              <span className="text-xs font-bold text-slate-800 block">شركة بوسطة (Bosta)</span>
                              <span className="text-[10px] text-slate-500">تغطية مصر والسعودية</span>
                            </div>
                          </div>
                          <span className="text-xs font-bold text-[#007E33] bg-[#EBF7EE] px-2.5 py-1 rounded-full border border-[#BCE4C7]">
                            840 شحنة
                          </span>
                        </div>

                        <div className="flex items-center justify-between p-3 rounded-container bg-[#FAFCFA] border border-slate-100">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-icon bg-[#EBF7EE] flex items-center justify-center text-[#00A844]">
                              <Truck className="w-4 h-4" />
                            </div>
                            <div>
                              <span className="text-xs font-bold text-slate-800 block">أرامكس (Aramex)</span>
                              <span className="text-[10px] text-slate-500">شحن دولي وسريع</span>
                            </div>
                          </div>
                          <span className="text-xs font-bold text-[#007E33] bg-[#EBF7EE] px-2.5 py-1 rounded-full border border-[#BCE4C7]">
                            400 شحنة
                          </span>
                        </div>
                      </div>

                      <button
                        onClick={() => setIsShippingModalOpen(true)}
                        className="w-full bg-[#00A844] hover:bg-[#008F3A] text-white text-xs font-bold py-3 rounded-control transition shadow-sm shadow-[#00A844]/25 font-['flat-jooza'] cursor-pointer flex items-center justify-center gap-2"
                      >
                        <span>إدارة شركات الشحن والبوالص</span>
                        <ArrowUpRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* KPI Cards in Clean Bento White Style */}
                  <OverviewMetrics metrics={metrics} />

                  {/* Live Orders Feed with clickable WhatsApp action on each order */}
                  <LiveOrdersFeed orders={orders} onConfirmWhatsApp={(order) => handleOpenWhatsApp(order)} />

                  {/* Ad Tracking & CAPI Summary Card */}
                  <AdTrackingCard />
                </div>
              )}

              {/* Sub-tab 2: Ad Tracking & CAPI */}
              {homeSubTab === 'tracking' && (
                <div className="space-y-5">
                  <AdTrackingCard />
                  <div className="bg-white border border-[#DCE8DF] rounded-surface p-6 shadow-xs">
                    <h3 className="text-base font-bold text-slate-900 font-['flat-jooza'] mb-2">
                      سجل إرسال أحداث ال CAPI (Event Log)
                    </h3>
                    <p className="text-xs text-slate-600 mb-4">
                      تفاصيل الأحداث المرسلة لحظياً إلى سيرفرات Meta و TikTok و Google
                    </p>
                    <div className="space-y-2 text-xs">
                      <div className="p-3 bg-[#FAFCFA] border border-slate-100 rounded-container flex items-center justify-between">
                        <span className="text-[#007E33] font-bold">مكتمل بنجاح • Purchase Event</span>
                        <span className="text-slate-600">طلب رقم #ORD-98241 • Meta CAPI + TikTok API</span>
                        <span className="text-slate-500">منذ 12 ثانية</span>
                      </div>
                      <div className="p-3 bg-[#FAFCFA] border border-slate-100 rounded-container flex items-center justify-between">
                        <span className="text-[#007E33] font-bold">مكتمل بنجاح • AddToCart Event</span>
                        <span className="text-slate-600">جلسة تسوق نشطة • Google Enhanced Conversions</span>
                        <span className="text-slate-500">منذ 45 ثانية</span>
                      </div>
                      <div className="p-3 bg-[#FAFCFA] border border-slate-100 rounded-container flex items-center justify-between">
                        <span className="text-[#007E33] font-bold">مكتمل بنجاح • InitiateCheckout</span>
                        <span className="text-slate-600">عميل جديد • مزامنة منع تكرار الأحداث مكتملة</span>
                        <span className="text-slate-500">منذ دقيقة</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Sub-tab 3: Shipping */}
              {homeSubTab === 'shipping' && (
                <div className="space-y-5">
                  <div className="bg-white border border-[#DCE8DF] rounded-surface p-7 shadow-xs">
                    <div className="flex items-center justify-between pb-5 border-b border-slate-100">
                      <div>
                        <h3 className="text-lg font-bold text-slate-900 font-['flat-jooza']">
                          إدارة شركات الشحن وبوالص التوصيل
                        </h3>
                        <p className="text-xs text-slate-600 mt-1">
                          الربط المباشر مع مزودي الخدمة وإصدار بوالص الشحن المجمعة
                        </p>
                      </div>
                      <button
                        onClick={() => setIsShippingModalOpen(true)}
                        className="bg-[#00A844] hover:bg-[#008F3A] text-white text-xs font-bold px-5 py-2.5 rounded-control transition shadow-xs font-['flat-jooza'] cursor-pointer flex items-center gap-2"
                      >
                        <Truck className="w-4 h-4" />
                        <span>إصدار بوالص جديدة</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mt-6">
                      <div className="bg-[#FAFCFA] border border-[#EAF0EC] p-5 rounded-container">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-sm font-bold text-slate-900 font-['flat-jooza']">شركة بوسطة (Bosta)</span>
                          <span className="text-[10px] bg-[#EBF7EE] text-[#007E33] font-bold px-2 py-0.5 rounded-full border border-[#BCE4C7]">متصل</span>
                        </div>
                        <p className="text-xs text-slate-600">الربط السحابي الآلي نشط ومحدث</p>
                        <div className="mt-3 text-xs font-bold text-slate-700">840 شحنة تم تسليمها</div>
                      </div>

                      <div className="bg-[#FAFCFA] border border-[#EAF0EC] p-5 rounded-container">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-sm font-bold text-slate-900 font-['flat-jooza']">أرامكس (Aramex)</span>
                          <span className="text-[10px] bg-[#EBF7EE] text-[#007E33] font-bold px-2 py-0.5 rounded-full border border-[#BCE4C7]">متصل</span>
                        </div>
                        <p className="text-xs text-slate-600">الشحن الدولي والسريع متزامن</p>
                        <div className="mt-3 text-xs font-bold text-slate-700">400 شحنة تم تسليمها</div>
                      </div>

                      <div className="bg-[#FAFCFA] border border-[#EAF0EC] p-5 rounded-container">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-sm font-bold text-slate-900 font-['flat-jooza']">سمسا (SMSA)</span>
                          <span className="text-[10px] bg-slate-100 text-slate-700 font-bold px-2 py-0.5 rounded-full border border-slate-200">جاهز للتفعيل</span>
                        </div>
                        <p className="text-xs text-slate-600">تغطية سريعة لجميع مدن المملكة</p>
                        <div className="mt-3 text-xs font-bold text-[#00A844] cursor-pointer hover:underline" onClick={() => setIsShippingModalOpen(true)}>
                          تفعيل الربط الآن
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {/* ================= PAGE: OTHER SECTIONS PLACEHOLDERS ================= */}
          {!BUILT_PAGES.includes(activePage) && (
            <div className="bg-white rounded-surface p-8 border border-slate-200 shadow-xs text-center space-y-4">
              <div className="w-16 h-16 rounded-icon bg-[#EBF7EE] text-[#00A844] flex items-center justify-center mx-auto">
                <Layers className="w-8 h-8" />
              </div>
              <h2 className="text-xl font-bold text-slate-900 font-['flat-jooza']">
                {currentMeta.title}
              </h2>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                {currentMeta.description}
              </p>
              <div className="pt-4 flex justify-center gap-3">
                <button
                  onClick={() => handleNavigate('orders')}
                  className="bg-[#00A844] hover:bg-[#008F3A] text-white text-xs font-bold px-5 py-2.5 rounded-control transition cursor-pointer"
                >
                  الانتقال إلى إدارة الطلبات
                </button>
                <button
                  onClick={() => handleNavigate('home')}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-5 py-2.5 rounded-control transition cursor-pointer"
                >
                  العودة للرئيسية
                </button>
              </div>
            </div>
          )}
        </div>
      </SidebarInset>

      {/* WhatsApp Confirmation Interactive Modal */}
      <WhatsAppConfirmModal
        isOpen={isWhatsAppModalOpen}
        onClose={() => setIsWhatsAppModalOpen(false)}
        order={selectedOrderForWhatsApp}
      />

      {/* Shipping Carriers & Waybills Modal */}
      <ShippingCarriersModal
        isOpen={isShippingModalOpen}
        onClose={() => setIsShippingModalOpen(false)}
      />
    </SidebarProvider>
  );
}

export default App;
