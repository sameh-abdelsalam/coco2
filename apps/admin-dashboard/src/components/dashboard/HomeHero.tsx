import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, ClipboardCheck, PackageCheck, Truck } from 'lucide-react';
import { SiWhatsapp } from 'react-icons/si';
import type { Overview } from '@/lib/api/reports-api';
import { formatMoney } from '@/lib/money';

const pill = 'bg-[#FFFFFF] border border-[#D4D4D4] p-3.5 rounded-container';

/**
 * The two cards at the top of the home page: confirmation and shipping now (orders waiting for
 * confirmation, the WhatsApp confirmation rate, shipped today) and the store's carriers. Every
 * figure comes from the server; the buttons open the real screens.
 */
export function HomeHero({ o }: { o: Overview }) {
  const navigate = useNavigate();
  const waRate = o.whatsappSent ? Math.round((o.whatsappConfirmed / o.whatsappSent) * 100) : null;
  const top = o.carriers.slice(0, 3);
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
      <section className="motion-enter lg:col-span-2 bg-white rounded-surface p-5 sm:p-6 border border-[#D4D4D4] shadow-xs flex flex-col justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 bg-[#F2F2F2] text-[#000000] border border-[#D4D4D4] px-3 py-1 rounded-badge text-xs">
            <ClipboardCheck className="w-3.5 h-3.5" />
            التأكيد والشحن
          </span>
          <h2 className="text-xl text-[#000000] mt-3">طلبات اليوم: {o.todayOrders}</h2>
          <p className="text-xs text-[#000000] mt-1 leading-relaxed">
            {o.autoConfirmed > 0 ? `${o.autoConfirmed} طلبًا تأكد تلقائيًا لعملاء موثوقين في هذه الفترة. ` : ''}
            يُرسَل طلب التأكيد عبر واتساب تلقائيًا لكل طلب جديد، ويرد العميل برقم.
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div className={pill}>
            <span className="text-[11px] text-[#000000] block">بانتظار التأكيد</span>
            <span className="text-xl text-[#000000] mt-1 block">{o.new} طلب</span>
          </div>
          <div className={pill}>
            <span className="text-[11px] text-[#000000] block">تأكيد عبر واتساب</span>
            <span className="text-xl text-[#000000] mt-1 block">{waRate === null ? 'لم يُرسل بعد' : `${waRate}%`}</span>
          </div>
          <div className={pill}>
            <span className="text-[11px] text-[#000000] block">شُحن اليوم</span>
            <span className="text-xl text-[#000000] mt-1 block">{o.todayShipped} شحنة</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/orders?tab=awaiting_confirmation')}
            className="motion-micro motion-press bg-[#1DB954] hover:bg-[#1ED760] text-[#000000] text-xs px-4 py-2.5 rounded-control flex items-center gap-2 cursor-pointer"
          >
            <SiWhatsapp className="w-4 h-4" />
            الطلبات بانتظار التأكيد
          </button>
          <button
            type="button"
            onClick={() => navigate('/orders?tab=processing')}
            className="motion-micro motion-press bg-white text-[#000000] border border-[#1ED760] text-xs px-4 py-2.5 rounded-control flex items-center gap-2 cursor-pointer"
          >
            <PackageCheck className="w-4 h-4 text-[#000000]" />
            تجهيز الطلبات وطباعة البوالص
          </button>
        </div>
      </section>

      <section className="motion-enter bg-white rounded-surface p-5 sm:p-6 border border-[#D4D4D4] shadow-xs flex flex-col justify-between gap-3">
        <div className="flex items-center justify-between">
          <span className="text-sm text-[#000000]">جهات الشحن</span>
          <span className="w-8 h-8 rounded-icon bg-[#000000] flex items-center justify-center text-[#1ED760]">
            <Truck className="w-4 h-4" />
          </span>
        </div>
        {top.length === 0 ? (
          <p className="text-xs text-[#000000]">لم تُشحن طلبات في هذه الفترة بعد.</p>
        ) : (
          <div className="space-y-2">
            {top.map((c) => (
              <div key={c.carrier} className="flex items-center justify-between gap-2 p-2.5 rounded-container bg-[#FFFFFF] border border-[#D4D4D4]">
                <div className="min-w-0">
                  <span className="block text-xs text-[#000000] truncate">{c.label}</span>
                  <span className="block text-[10px] text-[#000000]">
                    وصل {c.delivered}، رفض {c.refused}، في الطريق {c.onTheWay}
                  </span>
                </div>
                <span className="text-xs text-[#000000] bg-white px-2 py-0.5 rounded-badge border border-[#D4D4D4] whitespace-nowrap">{c.shipments} شحنة</span>
              </div>
            ))}
          </div>
        )}
        <p className="text-[11px] text-[#000000]">
          لدى شركات الشحن الآن: {formatMoney(o.heldByCarriers)}. في الطريق للتحصيل: {formatMoney(o.toCollect)}.
        </p>
        <button
          type="button"
          onClick={() => navigate('/shipping')}
          className="motion-micro motion-press w-full bg-[#1DB954] hover:bg-[#1ED760] text-[#000000] text-xs py-2.5 rounded-control cursor-pointer flex items-center justify-center gap-2"
        >
          إدارة جهات الشحن
          <ArrowUpRight className="w-4 h-4" />
        </button>
      </section>
    </div>
  );
}
