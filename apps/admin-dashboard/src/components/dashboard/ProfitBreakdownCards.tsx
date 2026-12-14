import { CalendarRange, Megaphone, Truck } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { ReportTable } from './ReportTable';
import type { CampaignProfit, CarrierProfit, DayProfit } from '@/lib/api/reports-api';
import { SOURCE_LABELS } from '@/components/abandoned-carts/carts-config';
import { ReportEmpty } from './ReportEmpty';
import { reportDay } from './report-day';
import { formatMoney } from '@/lib/money';

const tone = (n: number) => (n >= 0 ? 'text-[var(--c-brand)] font-bold' : 'text-rose-700 font-bold');
const signed = (n: number) => <span className={tone(n)}>{formatMoney(n)}</span>;

/** Each day's orders: what they brought less what they cost, newest first, green above zero and red below. */
export function DailyProfitCard({ days }: { days: DayProfit[] }) {
  return (
    <Card icon={CalendarRange} title="مكسب كل يوم" description="ما دخل من طلبات كل يوم ناقص تكلفتها (البضاعة والشحن والمرتجعات والرسوم)، قبل الإعلانات والتالف.">
      {days.length === 0 ? (
        <ReportEmpty text="لا توجد طلبات في هذه الفترة." />
      ) : (
        <ReportTable
          headers={['اليوم', 'الطلبات', 'الدخل', 'التكلفة', 'المكسب']}
          rows={[...days].reverse().map((d) => [reportDay(d.date), d.orders, formatMoney(d.income), formatMoney(d.costs), signed(d.net)])}
        />
      )}
    </Card>
  );
}

/** Every campaign: orders, what they brought, their cost and the spend, and whether it paid back. */
export function CampaignProfitCard({ campaigns }: { campaigns: CampaignProfit[] }) {
  const rows = [...campaigns].sort((a, b) => b.net - a.net);
  return (
    <Card icon={Megaphone} title="مكسب كل حملة إعلانية" description="طلبات كل حملة وما دخل منها، ناقص تكلفتها ومصروف الحملة في الفترة. الحملة بالأحمر صرفت أكثر مما كسبت.">
      {rows.length === 0 ? (
        <ReportEmpty text="لا توجد طلبات أو مصروف إعلانات في هذه الفترة." />
      ) : (
        <ReportTable
          headers={['المصدر', 'الحملة', 'الطلبات', 'الدخل', 'التكلفة', 'مصروف الإعلان', 'الصافي']}
          rows={rows.map((c) => [
            c.platform ? (SOURCE_LABELS[c.platform] ?? c.platform) : 'بدون إعلان',
            c.campaign || 'بدون حملة',
            c.orders,
            formatMoney(c.income),
            formatMoney(c.costs),
            formatMoney(c.spend),
            signed(c.net),
          ])}
        />
      )}
    </Card>
  );
}

/** Every shipping company: shipments, refusals and what its trips cost against what its orders brought. */
export function CarrierProfitCard({ carriers }: { carriers: CarrierProfit[] }) {
  return (
    <Card icon={Truck} title="تكلفة كل جهة شحن" description="شحنات كل جهة، والمرفوض منها، وتكلفة الشحن والمرتجعات، وما دخل من طلباتها.">
      {carriers.length === 0 ? (
        <ReportEmpty text="لم تُشحن طلبات في هذه الفترة بعد." />
      ) : (
        <ReportTable
          headers={['جهة الشحن', 'الشحنات', 'المرفوض', 'تكلفة الشحن', 'شحن المرتجعات', 'دخل طلباتها']}
          rows={carriers.map((c) => [c.label, c.shipments, c.refused, formatMoney(c.shipping), formatMoney(c.returnShipping), formatMoney(c.income)])}
        />
      )}
    </Card>
  );
}
