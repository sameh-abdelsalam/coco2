import { countWords } from '@/lib/count-words';
import { useNavigate } from 'react-router-dom';
import { Scale } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Stat } from '@/components/common/ModulePage';
import { StatusNote } from '@/components/data-table';
import { ReportTable } from './ReportTable';
import type { Profit } from '@/lib/api/reports-api';
import { formatMoney } from '@/lib/money';

/**
 * Is the store winning or losing (owner, 2026-12-04): the net of the period in green or red, every
 * amount that made it, where the money went, and what makes the figure less certain.
 */
export function ProfitCard({ p, periodLabel }: { p: Profit; periodLabel: string }) {
  const navigate = useNavigate();
  const win = p.net >= 0;
  return (
    <Card icon={Scale} title="صافي المكسب" description={`المبالغ التي دخلت للمتجر من طلبات ${periodLabel}، وكل تكلفة خرجت منها، والباقي للمتجر.`}>
      {/* The verdict, then what came in and what went out, side by side (owner, 2026-12-14). */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <Stat
          label={p.net === 0 ? 'لا ربح ولا خسارة في هذه الفترة' : win ? 'المتجر رابح في هذه الفترة' : 'المتجر خاسر في هذه الفترة'}
          value={<span dir="ltr">{formatMoney(p.net)}</span>}
          tone={win ? 'text-[var(--c-brand)]' : 'text-rose-700'}
        />
        <Stat label="ما دخل" value={formatMoney(p.income)} />
        <Stat label="ما خرج" value={formatMoney(p.costs)} />
      </div>

      <ReportTable
        headers={['البند', 'المبلغ']}
        rows={[
          ['المحصَّل من العملاء (بعد المردود)', formatMoney(p.received)],
          ['ما دفعه العملاء على المرتجعات', formatMoney(p.returnCharges)],
          ['تكلفة البضاعة المبيعة والمفقودة في الشحن', `- ${formatMoney(p.goods)}`],
          ['الشحن', `- ${formatMoney(p.shipping)}`],
          ['شحن المرتجعات', `- ${formatMoney(p.returnShipping)}`],
          ['رسوم التحصيل والدفع', `- ${formatMoney(p.fees)}`],
          ['القطع التالفة في المخزن', `- ${formatMoney(p.damaged)}`],
          ['الإعلانات', `- ${formatMoney(p.ads)}`],
          [win ? 'صافي المكسب' : 'صافي الخسارة', formatMoney(p.net)],
        ]}
      />

      {p.linesWithoutCost > 0 && (
        <button type="button" onClick={() => navigate('/products')} className="block w-full text-right cursor-pointer">
          <StatusNote tone="waiting" text={`${p.linesWithoutCost} من أصناف الطلبات بلا تكلفة شراء، فالمكسب الحقيقي أقل من الظاهر. أضف تكلفة المنتجات من صفحة المنتجات.`} />
        </button>
      )}
      {p.shipmentsWithoutCost > 0 && (
        <StatusNote tone="waiting" text={`${countWords(p.shipmentsWithoutCost, 'shipment')} بلا تكلفة شحن محفوظة (شُحنت قبل حفظ التكلفة أو لعنوان بلا سعر)، فلم تُحسب تكلفتها.`} />
      )}
      {p.goodsEstimated > 0 && <StatusNote tone="info" text={`${p.goodsEstimated} من الأصناف بيعت قبل حفظ تكلفة البيع، فحُسبت بتكلفتها الحالية.`} />}
      {p.damagedPending > 0 && <StatusNote tone="info" text={`قطع تالفة بقيمة ${formatMoney(p.damagedPending)} بانتظار القرار، ولم تُحسب بعد.`} />}
      {p.refundsPending > 0 && <StatusNote tone="waiting" text={`مبالغ مستحقة للعملاء عن مرتجعات بقيمة ${formatMoney(p.refundsPending)} لم تُرد بعد، وستُخصم من الصافي عند ردها.`} />}
      {p.adsPartial && <StatusNote tone="info" text="مصروف الإعلانات المكتوب مسجل لكل شهر، فحُسب منه نصيب أيام الفترة فقط." />}
      {p.adsNeedRate && <StatusNote tone="waiting" text="مصروف إعلانات ميتا بعملة أخرى ولم يُحسب. اكتب سعر التحويل في «منصات الإعلانات» من الإعدادات." />}
    </Card>
  );
}
