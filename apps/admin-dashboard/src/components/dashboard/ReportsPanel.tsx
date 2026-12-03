import { Download } from 'lucide-react';
import { Stat } from '@/components/common/ModulePage';
import { DetailsTable, exportToCsv } from '@/components/data-table';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { useOverview, type DayReport } from '@/lib/api/reports-api';
import { formatMoney } from '@/lib/money';
import { CarriersReport } from './CarriersReport';
import { useReportPeriod } from './report-period';

const dayFmt = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'short', day: 'numeric', month: 'short' });

const card = 'motion-enter bg-white rounded-surface border border-[#D4D4D4] shadow-xs p-4 sm:p-5 space-y-3';

/**
 * Reports (owner, 2026-11-29), counted on the server for any period: the orders by result, the
 * money, the carriers, each day and the best-selling products, with a CSV of the days.
 */
export function ReportsPanel() {
  const period = useReportPeriod('last_30_days');
  const { data, error, loading } = useOverview(period.from, period.to);
  // A failed period shows its reason, never the figures of the period asked before it.
  const o = error ? null : data;

  return (
    <div className="space-y-3">
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm text-[#000000]">التقارير</h2>
            <p className="text-xs text-[#000000]">الطلبات التي أُنشئت في الفترة ونتيجة كل منها حتى الآن.</p>
          </div>
          <div className="flex items-center gap-2">
            {loading && !o && <DotsSpinner />}
            {period.picker}
          </div>
        </div>
        {error && !o && <p className="text-xs text-[#000000]">{error}</p>}
        {o && (
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-2">
            <Stat label="الطلبات" value={o.orders} />
            <Stat label="استلمها العملاء" value={o.delivered} tone="text-[#000000]" />
            <Stat label="رفض الاستلام" value={o.refused} tone="text-[#000000]" />
            <Stat label="مرتجع أو استبدال" value={o.returned} />
            <Stat label="ملغي قبل الشحن" value={o.cancelled} />
            <Stat label="نسبة الاستلام" value={o.deliveryRate === null ? 'لا توجد' : `${o.deliveryRate}%`} />
            <Stat label="المبيعات المستلمة" value={formatMoney(o.sales)} />
            <Stat label="متوسط الطلب المستلم" value={formatMoney(o.averageSale)} />
            <Stat label="صافي المبالغ المستلمة" value={formatMoney(o.received)} sub="التحويلات والنقدي بعد خصم المبالغ المردودة" />
            <Stat label="لدى شركات الشحن ولم يُورَّد" value={formatMoney(o.heldByCarriers)} sub="قبل خصم رسوم الشحن والتحصيل" tone="text-[#000000]" />
            <Stat label="في الطريق للتحصيل" value={formatMoney(o.toCollect)} />
            <Stat label="تأكيد تلقائي" value={o.autoConfirmed} sub="عملاء موثوقون" />
          </div>
        )}
      </section>

      {o && (
        <>
          <section className={card}>
            <h3 className="text-sm text-[#000000]">جهات الشحن</h3>
            <CarriersReport carriers={o.carriers} />
          </section>

          <section className={card}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm text-[#000000]">الأيام</h3>
              <button
                type="button"
                onClick={() =>
                  exportToCsv<DayReport>(
                    o.days,
                    [
                      { header: 'اليوم', value: (d) => d.date },
                      { header: 'الطلبات', value: (d) => d.orders },
                      { header: 'استلمها العملاء', value: (d) => d.delivered },
                      { header: 'المبيعات المستلمة', value: (d) => d.sales },
                    ],
                    `report-${o.from}-${o.to}`,
                  )
                }
                className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-2 rounded-control text-xs bg-white border border-[#1ED760] text-[#000000] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                تصدير أيام الفترة
              </button>
            </div>
            <DetailsTable
              headers={['اليوم', 'الطلبات', 'استلمها العملاء', 'المبيعات المستلمة']}
              rows={[...o.days].reverse().map((d) => [dayFmt.format(new Date(d.date + 'T12:00:00')), d.orders, d.delivered, formatMoney(d.sales)])}
            />
          </section>

          <section className={card}>
            <h3 className="text-sm text-[#000000]">الأكثر مبيعًا</h3>
            {o.products.length === 0 ? (
              <p className="text-xs text-[#000000] text-center py-6">لا توجد طلبات مستلمة في هذه الفترة بعد.</p>
            ) : (
              <DetailsTable headers={['المنتج', 'القطع المستلمة', 'المبيعات']} rows={o.products.map((p) => [p.name, p.quantity, formatMoney(p.sales)])} />
            )}
          </section>
        </>
      )}
    </div>
  );
}
