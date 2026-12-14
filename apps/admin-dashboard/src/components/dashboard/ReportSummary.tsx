import { Gauge, Scale } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Stat } from '@/components/common/ModulePage';
import type { Overview, Profit } from '@/lib/api/reports-api';
import { formatMoney } from '@/lib/money';
import { ChangeTag } from './ChangeTag';

/**
 * The first report (owner, 2026-12-14): is the store winning, and the five figures a merchant reads
 * first, each against the previous period of the same length.
 */
export function ReportSummary({ o, p, prevO, prevP, periodLabel }: { o: Overview; p: Profit | null; prevO: Overview | null; prevP: Profit | null; periodLabel: string }) {
  return (
    <>
      {p && (
        <Card icon={Scale} title="هل المتجر يكسب؟" description={`المبالغ التي دخلت من طلبات ${periodLabel} ناقص كل تكلفتها، والباقي للمتجر.`}>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Stat
              label={p.net >= 0 ? 'صافي المكسب' : 'صافي الخسارة'}
              value={<span dir="ltr">{formatMoney(p.net)}</span>}
              tone={p.net >= 0 ? 'text-[var(--c-brand)]' : 'text-rose-700'}
              extra={<ChangeTag now={p.net} before={prevP?.net} />}
            />
            <Stat label="ما دخل" value={formatMoney(p.income)} extra={<ChangeTag now={p.income} before={prevP?.income} />} />
            <Stat label="ما خرج" value={formatMoney(p.costs)} extra={<ChangeTag now={p.costs} before={prevP?.costs} lowerIsBetter />} />
          </div>
        </Card>
      )}
      <Card icon={Gauge} title="أهم الأرقام" description="المبيعات والطلبات والتوصيل في الفترة، ومقارنة كل رقم بالفترة السابقة بنفس عدد الأيام.">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-2">
          <Stat label="المبيعات المستلمة" value={formatMoney(o.sales)} extra={<ChangeTag now={o.sales} before={prevO?.sales} />} />
          <Stat label="الطلبات" value={o.orders} extra={<ChangeTag now={o.orders} before={prevO?.orders} />} />
          <Stat label="متوسط الطلب المستلم" value={formatMoney(o.averageSale)} extra={<ChangeTag now={o.averageSale} before={prevO?.averageSale} />} />
          <Stat
            label="نسبة الاستلام"
            value={o.deliveryRate === null ? 'لا يوجد' : `${o.deliveryRate}%`}
            extra={o.deliveryRate === null ? undefined : <ChangeTag now={o.deliveryRate} before={prevO?.deliveryRate ?? undefined} />}
          />
          <Stat label="رفض الاستلام" value={o.refused} extra={<ChangeTag now={o.refused} before={prevO?.refused} lowerIsBetter />} />
        </div>
      </Card>
    </>
  );
}
