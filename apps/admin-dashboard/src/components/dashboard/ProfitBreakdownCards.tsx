import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarRange, Megaphone, Truck } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { DetailsTable } from '@/components/data-table';
import type { CampaignProfit, CarrierProfit, DayProfit } from '@/lib/api/reports-api';
import { SOURCE_LABELS } from '@/components/abandoned-carts/carts-config';
import { formatMoney } from '@/lib/money';

const tone = (n: number) => (n >= 0 ? 'text-[var(--c-brand)] font-bold' : 'text-rose-700 font-bold');
const signed = (n: number) => <span className={tone(n)}>{formatMoney(n)}</span>;

/** Each day's orders: what they brought less what they cost, green above zero and red below. */
export function DailyProfitCard({ days }: { days: DayProfit[] }) {
  const data = days.map((d) => ({ ...d, day: d.date.slice(5).replace('-', '/') }));
  return (
    <Card icon={CalendarRange} title="مكسب كل يوم" description="ما دخل من طلبات كل يوم ناقص تكلفتها (البضاعة والشحن والمرتجعات والرسوم)، قبل الإعلانات والتالف.">
      <div className="h-60" dir="ltr">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
            <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#BDBDBD' }} axisLine={false} tickLine={false} reversed />
            <YAxis
              tick={{ fontSize: 11, fill: '#BDBDBD' }}
              axisLine={false}
              tickLine={false}
              width={60}
              orientation="right"
              tickFormatter={(v: number) => v.toLocaleString('en-US')}
            />
            <ReferenceLine y={0} stroke="#444444" />
            <Tooltip formatter={(v: number) => formatMoney(v)} labelFormatter={(l: string) => l} cursor={{ fill: '#1B1B1B' }} />
            <Bar dataKey="net" name="المكسب" radius={4}>
              {data.map((d) => (
                <Cell key={d.date} fill={d.net >= 0 ? '#C6F432' : '#E11D48'} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

/** Every campaign: orders, what they brought, their cost and the spend, and whether it paid back. */
export function CampaignProfitCard({ campaigns }: { campaigns: CampaignProfit[] }) {
  const rows = [...campaigns].sort((a, b) => b.net - a.net);
  return (
    <Card icon={Megaphone} title="مكسب كل حملة إعلانية" description="طلبات كل حملة وما دخل منها، ناقص تكلفتها ومصروف الحملة في الفترة. الحملة بالأحمر صرفت أكثر مما كسبت.">
      {rows.length === 0 ? (
        <p className="text-xs text-[var(--c-muted)] text-center py-6">لا توجد طلبات أو مصروف إعلانات في هذه الفترة.</p>
      ) : (
        <DetailsTable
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
        <p className="text-xs text-[var(--c-muted)] text-center py-6">لم تُشحن طلبات في هذه الفترة بعد.</p>
      ) : (
        <DetailsTable
          headers={['جهة الشحن', 'الشحنات', 'المرفوض', 'تكلفة الشحن', 'شحن المرتجعات', 'دخل طلباتها']}
          rows={carriers.map((c) => [c.label, c.shipments, c.refused, formatMoney(c.shipping), formatMoney(c.returnShipping), formatMoney(c.income)])}
        />
      )}
    </Card>
  );
}
