import { Boxes, CreditCard, Crown, MapPin, MessageSquareWarning, PackageX, RotateCcw, TicketPercent, Users } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Stat } from '@/components/common/ModulePage';
import { ReportTable } from './ReportTable';
import type { Insights } from '@/lib/api/reports-api';
import { ReportEmpty } from './ReportEmpty';
import { formatMoney } from '@/lib/money';

const PLAN_LABELS: Record<string, string> = { cod: 'الدفع عند الاستلام', wallet: 'تحويل كامل مقدمًا', deposit: 'جزء مقدمًا والباقي عند الاستلام' };
const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : 'لا يوجد');

/**
 * One side of the store for the period (owner, 2026-12-04; one tab each, 2026-12-14), one card per job: how customers pay,
 * where orders go, returns and why, who buys, the discount codes and the stock now.
 */
export type InsightSection = 'payments' | 'governorates' | 'returns' | 'customers' | 'discounts' | 'stock';

export function InsightsCards({ i, section }: { i: Insights; section: InsightSection }) {
  const r = i.returns;
  const c = i.customers;
  const s = i.stock;
  return (
    <>
      {section === 'payments' && (
        <>
          <Card icon={CreditCard} title="طرق الدفع" description="طلبات كل طريقة دفع، ونسبة استلامها، وما دخل منها فعلًا.">
            {i.payments.length === 0 ? (
              <ReportEmpty text="لا توجد طلبات في هذه الفترة." />
            ) : (
              <ReportTable
                headers={['طريقة الدفع', 'الطلبات', 'استلمها العملاء', 'رفض', 'إجمالي الطلبات', 'المحصَّل']}
                rows={i.payments.map((p) => [PLAN_LABELS[p.plan] ?? (p.plan || 'غير محددة'), p.orders, p.delivered, p.refused, formatMoney(p.total), formatMoney(p.received)])}
              />
            )}
          </Card>
        </>
      )}

      {section === 'governorates' && (
        <>
          <Card icon={MapPin} title="المحافظات" description="طلبات كل محافظة ونتيجتها. المحافظة بنسبة استلام منخفضة تحتاج تأكيدًا أدق أو دفعًا مقدمًا.">
            {i.governorates.length === 0 ? (
              <ReportEmpty text="لا توجد طلبات في هذه الفترة." />
            ) : (
              <ReportTable
                headers={['المحافظة', 'الطلبات', 'استلمها العملاء', 'رفض', 'مرتجع أو استبدال', 'نسبة الاستلام']}
                rows={i.governorates.map((g) => [
                  g.name,
                  g.orders,
                  g.delivered,
                  g.refused,
                  g.returned,
                  g.rate === null ? (
                    'لا توجد طلبات منتهية'
                  ) : (
                    <span className={g.rate >= 80 ? 'text-[var(--c-brand)] font-bold' : g.rate >= 60 ? 'text-amber-700 font-bold' : 'text-rose-700 font-bold'}>{`${g.rate}%`}</span>
                  ),
                ])}
              />
            )}
          </Card>
        </>
      )}

      {section === 'returns' && (
        <>
          <Card icon={RotateCcw} title="المرتجعات والرفض" description="حالات الرفض والإرجاع والاستبدال لطلبات الفترة، ومن المسؤول.">
            <div className="motion-stagger grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2">
              <Stat label="كل الحالات" value={r.cases} />
              <Stat label="رفض الاستلام" value={r.refusals} tone="text-rose-700" />
              <Stat label="إرجاع" value={r.returns} />
              <Stat label="استبدال" value={r.exchanges} />
              <Stat label="خطأ المتجر" value={r.storeFault} sub={pct(r.storeFault, r.cases)} tone="text-amber-700" />
              <Stat label="قطع عادت تالفة" value={r.damaged} />
            </div>
          </Card>

          {r.reasons.length > 0 && (
            <Card icon={MessageSquareWarning} title="أسباب الرفض والإرجاع" description="أكثر الأسباب التي ذكرها العملاء في الفترة.">
              <ReportTable headers={['السبب', 'عدد الحالات']} rows={r.reasons.map((x) => [x.name, x.count])} />
            </Card>
          )}
        </>
      )}

      {section === 'returns' && r.products.length > 0 && (
        <Card icon={PackageX} title="المنتجات الأكثر إرجاعًا" description="المنتجات التي عادت أكثر في الفترة، وعدد قطعها.">
          <ReportTable headers={['المنتج', 'القطع']} rows={r.products.map((x) => [x.name, x.count])} />
        </Card>
      )}

      {section === 'customers' && (
        <>
          <Card icon={Users} title="العملاء" description="من اشترى في الفترة: عملاء جدد وعملاء عادوا للشراء.">
            <div className="motion-stagger grid grid-cols-3 gap-2">
              <Stat label="المشترون" value={c.buyers} />
              <Stat label="عملاء جدد" value={c.new} sub={pct(c.new, c.buyers)} />
              <Stat label="عادوا للشراء" value={c.returning} sub={pct(c.returning, c.buyers)} tone="text-[var(--c-brand)]" />
            </div>
          </Card>

          {c.top.length > 0 && (
            <Card icon={Crown} title="أكثر العملاء دفعًا" description="العملاء الذين دفعوا أكثر في الفترة، وعدد طلباتهم.">
              <ReportTable
                headers={['العميل', 'الهاتف', 'الطلبات', 'المحصَّل منه']}
                rows={c.top.map((x) => [x.name, <span dir="ltr">{x.phone}</span>, x.orders, formatMoney(x.received)])}
              />
            </Card>
          )}
        </>
      )}

      {section === 'discounts' && (
        <>
          <Card icon={TicketPercent} title="أكواد الخصم" description="كل كود استُخدم في الفترة: عدد الطلبات، وقيمة الخصم، ومبيعات طلباته التي استلمها العملاء.">
            {i.discounts.length === 0 ? (
              <ReportEmpty text="لم يُستخدم أي كود خصم في هذه الفترة." />
            ) : (
              <ReportTable
                headers={['الكود', 'الطلبات', 'قيمة الخصم', 'المبيعات المستلمة']}
                rows={i.discounts.map((d) => [<span dir="ltr">{d.code}</span>, d.orders, formatMoney(d.discount), formatMoney(d.sales)])}
              />
            )}
          </Card>
        </>
      )}

      {section === 'stock' && (
        <>
          <Card icon={Boxes} title="المخزون الآن" description="ما في المخزن الآن (لا يتغير بالفترة): قيمته بالتكلفة وبسعر البيع، وما نفد أو قارب على النفاد.">
            <div className="motion-stagger grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2">
              <Stat label="القطع في المخزن" value={s.pieces} />
              <Stat label="قيمته بالتكلفة" value={formatMoney(s.costValue)} />
              <Stat label="قيمته بسعر البيع" value={formatMoney(s.priceValue)} tone="text-[var(--c-brand)]" />
              <Stat label="نفد" value={s.out} tone="text-rose-700" />
              <Stat label="قارب على النفاد" value={s.low} sub={`${s.lowAt} قطع أو أقل`} tone="text-amber-700" />
              <Stat label="بلا تكلفة" value={s.withoutCost} sub="لا تدخل في القيمة بالتكلفة" />
            </div>
          </Card>
        </>
      )}
    </>
  );
}
