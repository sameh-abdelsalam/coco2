import { useState } from 'react';
import { SiWhatsapp } from 'react-icons/si';
import { ArrowUpRight, Package, Share2, Truck } from 'lucide-react';
import type { LiveOrder } from '@/types';
import { OverviewMetrics } from '@/components/dashboard/OverviewMetrics';
import { LiveOrdersFeed } from '@/components/dashboard/LiveOrdersFeed';
import { AdTrackingCard } from '@/components/marketing/AdTrackingCard';
import { WhatsAppConfirmModal } from '@/components/orders/WhatsAppConfirmModal';
import { ShippingCarriersModal } from '@/components/shipping/ShippingCarriersModal';
import { useCollection } from '@/lib/collection';
import { ordersStore } from '@/lib/orders-store';
import { toLiveOrder } from '@/components/orders/orders-list-config';
import { homeMetrics } from './home-metrics';

export type HomeSubTab = 'overview' | 'tracking' | 'shipping';

/**
 * Home page with three sub-tabs (overview, ad tracking, shipping). The figures and the live feed come from the orders.
 * The chosen sub-tab is owned by the app shell so it is kept when the merchant leaves and comes back.
 */
export function HomePage({ homeSubTab, setHomeSubTab }: { homeSubTab: HomeSubTab; setHomeSubTab: (tab: HomeSubTab) => void }) {
  const [allOrders] = useCollection(ordersStore);
  const metrics = homeMetrics(allOrders);
  const orders = allOrders.slice(0, 6).map(toLiveOrder);
  const [isWhatsAppModalOpen, setIsWhatsAppModalOpen] = useState(false);
  const [isShippingModalOpen, setIsShippingModalOpen] = useState(false);
  const [selectedOrderForWhatsApp, setSelectedOrderForWhatsApp] = useState<LiveOrder | null>(null);

  const handleOpenWhatsApp = (order?: LiveOrder) => {
    setSelectedOrderForWhatsApp(order || orders[0]);
    setIsWhatsAppModalOpen(true);
  };

  return (
    <>
      <div className="flex items-center justify-between gap-3 bg-white p-2 rounded-surface border border-[#E6E6E6] shadow-xs overflow-x-auto">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setHomeSubTab('overview')}
            className={`px-4 py-2 rounded-control text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
              homeSubTab === 'overview'
                ? 'bg-[#5B21D9] text-white shadow-xs'
                : 'text-[#555555] hover:bg-[#F3EEFF] hover:text-[#4A12B8]'
            }`}
          >
            <Package className="w-4 h-4" />
            <span>النظرة العامة والطلبات</span>
          </button>

          <button
            onClick={() => setHomeSubTab('tracking')}
            className={`px-4 py-2 rounded-control text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
              homeSubTab === 'tracking'
                ? 'bg-[#5B21D9] text-white shadow-xs'
                : 'text-[#555555] hover:bg-[#F3EEFF] hover:text-[#4A12B8]'
            }`}
          >
            <Share2 className="w-4 h-4" />
            <span>تتبع الإعلانات وال CAPI</span>
          </button>

          <button
            onClick={() => setHomeSubTab('shipping')}
            className={`px-4 py-2 rounded-control text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
              homeSubTab === 'shipping'
                ? 'bg-[#5B21D9] text-white shadow-xs'
                : 'text-[#555555] hover:bg-[#F3EEFF] hover:text-[#4A12B8]'
            }`}
          >
            <Truck className="w-4 h-4" />
            <span>شركات الشحن والبوالص</span>
          </button>
        </div>

        <div className="hidden sm:flex items-center gap-2 px-3 py-1 rounded-control bg-[#F3EEFF] border border-[#E6E6E6] text-[12.5px] text-[#555555]">
          <span>المتجر:</span>
          <span className="font-bold text-[#333333]">متجر النور للأزياء</span>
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
                  <div className="inline-flex items-center bg-[#EBF7EE] text-[#4A12B8] border border-[#BCE4C7] px-3.5 py-1.5 rounded-full text-xs font-bold">
                    <span>منظومة الشحن والتأكيدات</span>
                  </div>
                  <span className="text-[12.5px] font-bold text-[#4A12B8] bg-[#EBF7EE] border border-[#BCE4C7] px-2.5 py-0.5 rounded-full">
                    جاهز للتشغيل
                  </span>
                </div>

                <h2 className="text-xl sm:text-2xl font-bold text-slate-950 mt-4">
                  تأكيد وشحن الطلبات عبر الواتساب والشركات
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-2 leading-relaxed max-w-xl">
                  إرسال رسائل تأكيد فورية بنقرة واحدة عبر WhatsApp Cloud API مع ربط مباشر بشركات الشحن (بوسطة وأرامكس) لتقليل ارتجاع الطلبات.
                </p>
              </div>

              {/* 3 Metric Pills inside the card */}
              <div className="grid grid-cols-3 gap-3 my-5 pt-4 border-t border-slate-100">
                <div className="bg-[#FAFCFA] border border-[#EAF0EC] p-3.5 rounded-container">
                  <span className="text-[12.5px] text-slate-500 font-medium block">طلبات تحت التأكيد</span>
                  <span className="text-xl font-bold text-slate-900 mt-1 block">384 طلب</span>
                </div>
                <div className="bg-[#FAFCFA] border border-[#EAF0EC] p-3.5 rounded-container">
                  <span className="text-[12.5px] text-slate-500 font-medium block">تأكيدات الواتساب</span>
                  <span className="text-xl font-bold text-[#5B21D9] mt-1 block">99.4%</span>
                </div>
                <div className="bg-[#FAFCFA] border border-[#EAF0EC] p-3.5 rounded-container">
                  <span className="text-[12.5px] text-slate-500 font-medium block">تم شحنه اليوم</span>
                  <span className="text-xl font-bold text-slate-900 mt-1 block">1,240 شحنة</span>
                </div>
              </div>

              {/* Quick Action Buttons */}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={() => handleOpenWhatsApp()}
                  className="bg-[#5B21D9] hover:bg-[#4A12B8] text-white text-xs font-bold px-5 py-3 rounded-control transition shadow-md shadow-[#5B21D9]/25 flex items-center gap-2 cursor-pointer"
                >
                  <SiWhatsapp className="w-4 h-4" />
                  <span>إرسال تأكيد واتساب للطلبات الجديدة</span>
                </button>

                <button
                  onClick={() => setIsShippingModalOpen(true)}
                  className="bg-[#FAFCFA] hover:bg-slate-100 text-slate-700 border border-[#DCE8DF] text-xs font-bold px-5 py-3 rounded-control transition flex items-center gap-2 cursor-pointer"
                >
                  <Truck className="w-4 h-4 text-[#5B21D9]" />
                  <span>توليد بوالص الشحن (Bulk AWB)</span>
                </button>
              </div>
            </div>

            {/* Secondary Bento Card: Multi-Carrier Shipping Integrations */}
            <div className="bg-white rounded-surface p-6 sm:p-7 border border-[#DCE8DF] shadow-xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">
                    شركات الشحن المربوطة
                  </span>
                  <div className="w-8 h-8 rounded-icon bg-[#EBF7EE] flex items-center justify-center text-[#5B21D9]">
                    <Truck className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-[12.5px] text-slate-600 mt-1">
                  ربط آلي للبوالص وتتبع الشحنات
                </p>
              </div>

              <div className="space-y-3 my-4">
                <div className="flex items-center justify-between p-3 rounded-container bg-[#FAFCFA] border border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-icon bg-[#EBF7EE] flex items-center justify-center text-[#5B21D9]">
                      <Package className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="text-xs font-bold text-slate-800 block">شركة بوسطة (Bosta)</span>
                      <span className="text-[11.5px] text-slate-500">تغطية مصر والسعودية</span>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-[#4A12B8] bg-[#EBF7EE] px-2.5 py-1 rounded-full border border-[#BCE4C7]">
                    840 شحنة
                  </span>
                </div>

                <div className="flex items-center justify-between p-3 rounded-container bg-[#FAFCFA] border border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-icon bg-[#EBF7EE] flex items-center justify-center text-[#5B21D9]">
                      <Truck className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="text-xs font-bold text-slate-800 block">أرامكس (Aramex)</span>
                      <span className="text-[11.5px] text-slate-500">شحن دولي وسريع</span>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-[#4A12B8] bg-[#EBF7EE] px-2.5 py-1 rounded-full border border-[#BCE4C7]">
                    400 شحنة
                  </span>
                </div>
              </div>

              <button
                onClick={() => setIsShippingModalOpen(true)}
                className="w-full bg-[#5B21D9] hover:bg-[#4A12B8] text-white text-xs font-bold py-3 rounded-control transition shadow-sm shadow-[#5B21D9]/25 cursor-pointer flex items-center justify-center gap-2"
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
            <h3 className="text-base font-bold text-slate-900 mb-2">
              سجل إرسال أحداث ال CAPI (Event Log)
            </h3>
            <p className="text-xs text-slate-600 mb-4">
              تفاصيل الأحداث المرسلة لحظياً إلى سيرفرات Meta و TikTok و Google
            </p>
            <div className="space-y-2 text-xs">
              <div className="p-3 bg-[#FAFCFA] border border-slate-100 rounded-container flex items-center justify-between">
                <span className="text-[#4A12B8] font-bold">مكتمل بنجاح • Purchase Event</span>
                <span className="text-slate-600">طلب رقم OR-10423 • Meta CAPI + TikTok API</span>
                <span className="text-slate-500">منذ 12 ثانية</span>
              </div>
              <div className="p-3 bg-[#FAFCFA] border border-slate-100 rounded-container flex items-center justify-between">
                <span className="text-[#4A12B8] font-bold">مكتمل بنجاح • AddToCart Event</span>
                <span className="text-slate-600">جلسة تسوق نشطة • Google Enhanced Conversions</span>
                <span className="text-slate-500">منذ 45 ثانية</span>
              </div>
              <div className="p-3 bg-[#FAFCFA] border border-slate-100 rounded-container flex items-center justify-between">
                <span className="text-[#4A12B8] font-bold">مكتمل بنجاح • InitiateCheckout</span>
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
                <h3 className="text-lg font-bold text-slate-900">
                  إدارة شركات الشحن وبوالص التوصيل
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  الربط المباشر مع مزودي الخدمة وإصدار بوالص الشحن المجمعة
                </p>
              </div>
              <button
                onClick={() => setIsShippingModalOpen(true)}
                className="bg-[#5B21D9] hover:bg-[#4A12B8] text-white text-xs font-bold px-5 py-2.5 rounded-control transition shadow-xs cursor-pointer flex items-center gap-2"
              >
                <Truck className="w-4 h-4" />
                <span>إصدار بوالص جديدة</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mt-6">
              <div className="bg-[#FAFCFA] border border-[#EAF0EC] p-5 rounded-container">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-bold text-slate-900">شركة بوسطة (Bosta)</span>
                  <span className="text-[11.5px] bg-[#EBF7EE] text-[#4A12B8] font-bold px-2 py-0.5 rounded-full border border-[#BCE4C7]">متصل</span>
                </div>
                <p className="text-xs text-slate-600">الربط السحابي الآلي نشط ومحدث</p>
                <div className="mt-3 text-xs font-bold text-slate-700">840 شحنة تم تسليمها</div>
              </div>

              <div className="bg-[#FAFCFA] border border-[#EAF0EC] p-5 rounded-container">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-bold text-slate-900">أرامكس (Aramex)</span>
                  <span className="text-[11.5px] bg-[#EBF7EE] text-[#4A12B8] font-bold px-2 py-0.5 rounded-full border border-[#BCE4C7]">متصل</span>
                </div>
                <p className="text-xs text-slate-600">الشحن الدولي والسريع متزامن</p>
                <div className="mt-3 text-xs font-bold text-slate-700">400 شحنة تم تسليمها</div>
              </div>

              <div className="bg-[#FAFCFA] border border-[#EAF0EC] p-5 rounded-container">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-bold text-slate-900">سمسا (SMSA)</span>
                  <span className="text-[11.5px] bg-slate-100 text-slate-700 font-bold px-2 py-0.5 rounded-full border border-slate-200">جاهز للتفعيل</span>
                </div>
                <p className="text-xs text-slate-600">تغطية سريعة لجميع مدن المملكة</p>
                <div className="mt-3 text-xs font-bold text-[#5B21D9] cursor-pointer hover:underline" onClick={() => setIsShippingModalOpen(true)}>
                  تفعيل الربط الآن
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <WhatsAppConfirmModal isOpen={isWhatsAppModalOpen} onClose={() => setIsWhatsAppModalOpen(false)} order={selectedOrderForWhatsApp} />
      <ShippingCarriersModal isOpen={isShippingModalOpen} onClose={() => setIsShippingModalOpen(false)} />
    </>
  );
}
