import { countWords } from '@/lib/count-words';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { ArrowUpRight, ClipboardCheck, PackageCheck, Truck } from 'lucide-react';
import { WhatsAppIcon } from '@/components/common/BrandIcons';
import type { Overview } from '@/lib/api/reports-api';
import { can } from '@/lib/api/session';
import { formatMoney } from '@/lib/money';
import { Stat } from '@/components/common/ModulePage';
import { ReportTable } from './ReportTable';
import { ReportEmpty } from './ReportEmpty';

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
      <Card icon={ClipboardCheck} title="التأكيد والشحن" description="الطلبات الجديدة وتأكيدها عبر واتساب، وما شُحن اليوم." className="lg:col-span-2">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          <Stat label="طلبات اليوم" value={o.todayOrders} />
          <Stat label="بانتظار التأكيد" value={o.new} tone={o.new > 0 ? 'text-amber-700' : undefined} />
          <Stat label="تأكيد عبر واتساب" value={waRate === null ? 'لا يوجد' : `${waRate}%`} tone="text-[var(--c-brand)]" />
          <Stat label="شُحن اليوم" value={o.todayShipped} />
        </div>
        {o.autoConfirmed > 0 && <p className="text-xs text-[var(--c-text-2)]">تأكد {countWords(o.autoConfirmed, 'order')} تلقائيًا لعملاء موثوقين في هذه الفترة.</p>}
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

      <Card icon={Truck} title="جهات الشحن" description="أكثر ثلاث جهات شحنت لك في الفترة، وما معها من مبالغ.">
        <div className="grid grid-cols-2 gap-2">
          <Stat label="عند جهات الشحن" value={formatMoney(o.heldByCarriers)} tone="text-amber-700" />
          <Stat label="في الطريق للتحصيل" value={formatMoney(o.toCollect)} />
        </div>
        {top.length === 0 ? (
          <ReportEmpty text="لم تُشحن طلبات في هذه الفترة بعد." />
        ) : (
          <ReportTable headers={['الجهة', 'الشحنات', 'وصل', 'رفض']} rows={top.map((c) => [c.label, c.shipments, c.delivered, c.refused])} />
        )}
        {can('settings.manage') && (
          <button
            type="button"
            onClick={() => navigate('/settings/shipping')}
            className="motion-micro motion-press w-full bg-[var(--c-brand)] hover:bg-[var(--c-brand-hover)] text-[var(--c-on-brand)] text-xs py-2.5 rounded-control cursor-pointer flex items-center justify-center gap-2"
          >
            إدارة جهات الشحن
            <ArrowUpRight className="w-4 h-4" />
          </button>
        )}
      </Card>
    </div>
  );
}
