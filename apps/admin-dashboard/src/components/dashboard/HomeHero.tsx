import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { ArrowUpRight, ClipboardCheck, PackageCheck, Truck } from 'lucide-react';
import { WhatsAppIcon } from '@/components/common/BrandIcons';
import type { Overview } from '@/lib/api/reports-api';
import { formatMoney } from '@/lib/money';

const pill = 'bg-[var(--c-surface-2)] border border-[var(--c-line)] p-3.5 rounded-container';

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
      <Card
        icon={ClipboardCheck}
        title="التأكيد والشحن"
        description="يُرسَل طلب التأكيد عبر واتساب تلقائيًا لكل طلب جديد، ويرد العميل برقم."
        className="lg:col-span-2"
        bodyClassName="p-5 sm:p-6 space-y-4"
      >
        <div>
          <h3 className="text-xl text-[var(--c-text)]">طلبات اليوم: {o.todayOrders}</h3>
          {o.autoConfirmed > 0 && <p className="text-xs text-[var(--c-text-2)] mt-1 leading-relaxed">{o.autoConfirmed} طلبًا تأكد تلقائيًا لعملاء موثوقين في هذه الفترة.</p>}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div className={pill}>
            <span className="text-[11px] text-[var(--c-text-2)] block">بانتظار التأكيد</span>
            <span className="text-xl text-[var(--c-text)] mt-1 block">{o.new} طلب</span>
          </div>
          <div className={pill}>
            <span className="text-[11px] text-[var(--c-text-2)] block">تأكيد عبر واتساب</span>
            <span className="text-xl text-[var(--c-brand)] mt-1 block">{waRate === null ? 'لم يُرسل بعد' : `${waRate}%`}</span>
          </div>
          <div className={pill}>
            <span className="text-[11px] text-[var(--c-text-2)] block">شُحن اليوم</span>
            <span className="text-xl text-[var(--c-text)] mt-1 block">{o.todayShipped} شحنة</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/orders?tab=awaiting_confirmation')}
            className="motion-micro motion-press bg-[var(--c-brand)] hover:bg-[var(--c-brand-hover)] text-[var(--c-on-brand)] text-xs px-4 py-2.5 rounded-control flex items-center gap-2 cursor-pointer"
          >
            <WhatsAppIcon className="w-4 h-4" />
            الطلبات بانتظار التأكيد
          </button>
          <button
            type="button"
            onClick={() => navigate('/orders?tab=processing')}
            className="motion-micro motion-press bg-[var(--c-surface)] text-[var(--c-text)] border border-[var(--c-line-strong)] text-xs px-4 py-2.5 rounded-control flex items-center gap-2 cursor-pointer"
          >
            <PackageCheck className="w-4 h-4 text-[var(--c-brand)]" />
            تجهيز الطلبات وطباعة البوالص
          </button>
        </div>
      </Card>

      <Card icon={Truck} title="جهات الشحن" description="أكثر ثلاث جهات شحنت لك في الفترة، وما معها من مبالغ." bodyClassName="p-5 sm:p-6 space-y-3">
        {top.length === 0 ? (
          <p className="text-xs text-[var(--c-muted)]">لم تُشحن طلبات في هذه الفترة بعد.</p>
        ) : (
          <div className="space-y-2">
            {top.map((c) => (
              <div key={c.carrier} className="flex items-center justify-between gap-2 p-2.5 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]">
                <div className="min-w-0">
                  <span className="block text-xs text-[var(--c-text)] truncate">{c.label}</span>
                  <span className="block text-[10px] text-[var(--c-text-2)]">
                    وصل {c.delivered}، رفض {c.refused}، في الطريق {c.onTheWay}
                  </span>
                </div>
                <span className="text-xs text-[var(--c-brand)] bg-[var(--c-surface)] px-2 py-0.5 rounded-badge border border-[var(--c-line)] whitespace-nowrap">
                  {c.shipments} شحنة
                </span>
              </div>
            ))}
          </div>
        )}
        <p className="text-[11px] text-[var(--c-text-2)]">
          لدى جهات الشحن والمندوبين الآن قبل خصم الرسوم: {formatMoney(o.heldByCarriers)}. في الطريق للتحصيل: {formatMoney(o.toCollect)}.
        </p>
        <button
          type="button"
          onClick={() => navigate('/shipping')}
          className="motion-micro motion-press w-full bg-[var(--c-brand)] hover:bg-[var(--c-brand-hover)] text-[var(--c-on-brand)] text-xs py-2.5 rounded-control cursor-pointer flex items-center justify-center gap-2"
        >
          إدارة جهات الشحن
          <ArrowUpRight className="w-4 h-4" />
        </button>
      </Card>
    </div>
  );
}
