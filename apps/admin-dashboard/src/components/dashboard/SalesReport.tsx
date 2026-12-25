import { CalendarDays, Download, TrendingUp, Wallet } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Stat } from '@/components/common/ModulePage';
import { exportToCsv } from '@/components/data-table';
import type { DayReport, Overview } from '@/lib/api/reports-api';
import { formatMoney } from '@/lib/money';
import { ReportTable } from './ReportTable';
import { ReportEmpty } from './ReportEmpty';
import { reportDay } from './report-day';

/** The period's sales: the amounts, each day and the best sellers (returned pieces taken out on the server). */
export function SalesReport({ o }: { o: Overview }) {
  return (
    <>
      <Card icon={Wallet} title="مبالغ الفترة" description="ما استلمه العملاء، وما دفعوه فعلًا بعد خصم المردود، وما حصّلته جهات الشحن ولم يُورَّد بعد.">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-2">
          <Stat label="المبيعات المستلمة" value={formatMoney(o.sales)} />
          <Stat label="متوسط الطلب المستلم" value={formatMoney(o.averageSale)} />
          <Stat label="دفعه العملاء" value={formatMoney(o.received)} />
          <Stat label="عند جهات الشحن الآن" value={formatMoney(o.heldByCarriers)} tone="text-amber-700" />
          <Stat label="في الطريق للتحصيل الآن" value={formatMoney(o.toCollect)} />
        </div>
      </Card>
      <Card
        icon={CalendarDays}
        title="الأيام"
        description="طلبات كل يوم في الفترة ومبيعاته المستلمة، الأحدث أولًا."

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
        <ReportTable
          headers={['اليوم', 'الطلبات', 'استلمها العملاء', 'المبيعات المستلمة']}
          rows={[...o.days].reverse().map((d) => [reportDay(d.date), d.orders, d.delivered, formatMoney(d.sales)])}
        />
      </Card>
      <Card icon={TrendingUp} title="الأكثر مبيعًا" description="المنتجات التي استلمها العملاء فعلًا في الفترة، الأكثر أولًا.">
        {o.products.length === 0 ? (
          <ReportEmpty text="لا توجد طلبات مستلمة في هذه الفترة بعد." />
        ) : (
          <ReportTable headers={['المنتج', 'القطع المستلمة', 'المبيعات']} rows={o.products.map((p) => [p.name, p.quantity, formatMoney(p.sales)])} />
        )}
      </Card>
    </>
  );
}
