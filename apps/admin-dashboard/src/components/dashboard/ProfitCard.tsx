import { useNavigate } from 'react-router-dom';
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Scale } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { DetailsTable, StatusNote } from '@/components/data-table';
import type { Profit } from '@/lib/api/reports-api';
import { formatMoney } from '@/lib/money';
import { cn } from 'cn';

/** The period's costs, one bar each, largest first (zero costs left out). */
const costBars = (p: Profit) =>
  [
    { name: 'تكلفة البضاعة', value: p.goods },
    { name: 'الشحن', value: p.shipping },
    { name: 'شحن المرتجعات', value: p.returnShipping },
    { name: 'رسوم التحصيل والدفع', value: p.fees },
    { name: 'التالف', value: p.damaged },
    { name: 'الإعلانات', value: p.ads },
  ]
    .filter((c) => c.value > 0)
    .sort((a, b) => b.value - a.value);

/**
 * Is the store winning or losing (owner, 2026-12-04): the net of the period in green or red, every
 * amount that made it, where the money went, and what makes the figure less certain.
 */
export function ProfitCard({ p, periodLabel }: { p: Profit; periodLabel: string }) {
  const navigate = useNavigate();
  const win = p.net >= 0;
  const bars = costBars(p);
  return (
    <Card icon={Scale} title="صافي المكسب" description={`المبالغ التي دخلت للمتجر من طلبات ${periodLabel}، وكل تكلفة خرجت منها، والباقي للمتجر.`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-[var(--c-text-2)]">{win ? 'المتجر رابح في هذه الفترة' : 'المتجر خاسر في هذه الفترة'}</p>
          <p className={cn('text-3xl font-bold', win ? 'text-[var(--c-brand)]' : 'text-rose-700')} dir="ltr">
            {formatMoney(p.net)}
          </p>
        </div>
        <p className="text-xs text-[var(--c-text-2)]">
          دخل {formatMoney(p.income)} وخرج {formatMoney(p.costs)}
        </p>
      </div>

      <DetailsTable
        headers={['البند', 'المبلغ']}
        rows={[
          ['المحصَّل من العملاء (بعد المردود)', formatMoney(p.received)],
          ['ما دفعه العملاء على المرتجعات', formatMoney(p.returnCharges)],
          ['تكلفة البضاعة التي بقيت مع العملاء', `- ${formatMoney(p.goods)}`],
          ['الشحن', `- ${formatMoney(p.shipping)}`],
          ['شحن المرتجعات', `- ${formatMoney(p.returnShipping)}`],
          ['رسوم التحصيل والدفع', `- ${formatMoney(p.fees)}`],
          ['القطع التالفة', `- ${formatMoney(p.damaged)}`],
          ['الإعلانات', `- ${formatMoney(p.ads)}`],
          [win ? 'صافي المكسب' : 'صافي الخسارة', formatMoney(p.net)],
        ]}
      />

      {bars.length > 0 && (
        <div className="h-56" aria-label="أين ذهبت المبالغ">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={bars} layout="vertical" margin={{ top: 4, right: 8, bottom: 4, left: 8 }}>
              <XAxis type="number" reversed hide />
              <YAxis type="category" dataKey="name" orientation="right" width={130} tick={{ fontSize: 12, fill: '#F2F2F2' }} axisLine={false} tickLine={false} />
              <Tooltip formatter={(v: number) => formatMoney(v)} cursor={{ fill: '#1B1B1B' }} />
              <Bar dataKey="value" radius={7} barSize={18}>
                {bars.map((b) => (
                  <Cell key={b.name} fill={b.name === 'تكلفة البضاعة' ? '#C6F432' : '#444444'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {p.linesWithoutCost > 0 && (
        <button type="button" onClick={() => navigate('/products')} className="block w-full text-right cursor-pointer">
          <StatusNote tone="waiting" text={`${p.linesWithoutCost} من أصناف الطلبات بلا تكلفة شراء، فالمكسب الحقيقي أقل من الظاهر. أضف تكلفة المنتجات من صفحة المنتجات.`} />
        </button>
      )}
      {p.shipmentsWithoutCost > 0 && (
        <StatusNote tone="waiting" text={`${p.shipmentsWithoutCost} شحنة بلا تكلفة شحن محفوظة (شُحنت قبل حفظ التكلفة أو لعنوان بلا سعر)، فلم تُحسب تكلفتها.`} />
      )}
      {p.goodsEstimated > 0 && <StatusNote tone="info" text={`${p.goodsEstimated} من الأصناف بيعت قبل حفظ تكلفة البيع، فحُسبت بتكلفتها الحالية.`} />}
      {p.damagedPending > 0 && <StatusNote tone="info" text={`قطع تالفة بقيمة ${formatMoney(p.damagedPending)} بانتظار القرار، ولم تُحسب بعد.`} />}
      {p.adsPartial && <StatusNote tone="info" text="الإعلانات مسجلة لكل شهر، فحُسب منها نصيب أيام الفترة فقط." />}
    </Card>
  );
}
