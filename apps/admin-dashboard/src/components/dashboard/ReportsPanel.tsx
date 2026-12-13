import { CalendarDays, ChartColumn, Download, TrendingUp, Truck } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Stat } from '@/components/common/ModulePage';
import { DetailsTable, exportToCsv } from '@/components/data-table';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { useInsights, useOverview, type DayReport } from '@/lib/api/reports-api';
import { InsightsCards } from './InsightsCards';
import { formatMoney } from '@/lib/money';
import { CarriersReport } from './CarriersReport';
import { useReportPeriod } from './report-period';

const dayFmt = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'short', day: 'numeric', month: 'short' });

/**
 * Reports (owner, 2026-11-29), counted on the server for any period: the orders by result, the
 * money, the carriers, each day and the best-selling products, with a CSV of the days.
 */
export function ReportsPanel() {
  const period = useReportPeriod('last_30_days');
  const { data, error, loading } = useOverview(period.from, period.to);
  // A failed period shows its reason, never the figures of the period asked before it.
  const o = error ? null : data;
  const insights = useInsights(period.from, period.to);
  const ins = insights.error ? null : insights.data;

  return (
    <div className="space-y-3">
      <Card
        icon={ChartColumn}
        title="التقارير"
        description="الطلبات التي أُنشئت في الفترة ونتيجة كل منها حتى الآن."
        bodyClassName="p-4 sm:p-5 space-y-3"
        aside={
          <div className="flex items-center gap-2">
            {loading && !o && <DotsSpinner />}
            {period.picker}
          </div>
        }
      >
        {error && !o && <p className="text-xs text-rose-700">{error}</p>}
        {o && (
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-2">
            <Stat label="الطلبات" value={o.orders} />
            <Stat label="استلمها العملاء" value={o.delivered} tone="text-[var(--c-brand)]" />
            <Stat label="رفض الاستلام" value={o.refused} tone="text-rose-700" />
            <Stat label="مرتجع أو استبدال" value={o.returned} />
            <Stat label="ملغي قبل الشحن" value={o.cancelled} />
            <Stat label="نسبة الاستلام" value={o.deliveryRate === null ? 'لا توجد' : `${o.deliveryRate}%`} />
            <Stat label="المبيعات المستلمة" value={formatMoney(o.sales)} />
            <Stat label="متوسط الطلب المستلم" value={formatMoney(o.averageSale)} />
            <Stat label="صافي المبالغ المستلمة" value={formatMoney(o.received)} sub="التحويلات والنقدي بعد خصم المبالغ المردودة" />
            <Stat label="لدى جهات الشحن والمندوبين ولم يُورَّد" value={formatMoney(o.heldByCarriers)} sub="قبل خصم رسوم الشحن والتحصيل" tone="text-amber-700" />
            <Stat label="في الطريق للتحصيل" value={formatMoney(o.toCollect)} />
            <Stat label="تأكيد تلقائي" value={o.autoConfirmed} sub="عملاء موثوقون" />
          </div>
        )}
      </Card>

      {o && (
        <>
          <Card icon={Truck} title="جهات الشحن" description="شحنات الفترة لكل جهة ونتيجتها." bodyClassName="p-4 sm:p-5 space-y-3">
            <CarriersReport carriers={o.carriers} />
          </Card>

          <Card
            icon={CalendarDays}
            title="الأيام"
            description="طلبات كل يوم في الفترة ومبيعاته المستلمة، الأحدث أولًا."
            bodyClassName="p-4 sm:p-5 space-y-3"
            aside={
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
                className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-2 rounded-control text-xs bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-[var(--c-text)] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                تصدير أيام الفترة
              </button>
            }
          >
            <DetailsTable
              headers={['اليوم', 'الطلبات', 'استلمها العملاء', 'المبيعات المستلمة']}
              rows={[...o.days].reverse().map((d) => [dayFmt.format(new Date(d.date + 'T12:00:00')), d.orders, d.delivered, formatMoney(d.sales)])}
            />
          </Card>

          <Card icon={TrendingUp} title="الأكثر مبيعًا" description="المنتجات التي استلمها العملاء فعلًا في الفترة، الأكثر أولًا." bodyClassName="p-4 sm:p-5 space-y-3">
            {o.products.length === 0 ? (
              <p className="text-xs text-[var(--c-muted)] text-center py-6">لا توجد طلبات مستلمة في هذه الفترة بعد.</p>
            ) : (
              <DetailsTable headers={['المنتج', 'القطع المستلمة', 'المبيعات']} rows={o.products.map((p) => [p.name, p.quantity, formatMoney(p.sales)])} />
            )}
          </Card>
          {insights.error && <p className="text-xs text-rose-700">تعذّر تحميل مؤشرات الفترة: {insights.error}</p>}
          {ins && <InsightsCards i={ins} />}
        </>
      )}
    </div>
  );
}
