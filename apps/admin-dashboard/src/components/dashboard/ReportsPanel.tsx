import { useState } from 'react';
import { Boxes, LayoutDashboard, ListChecks, Megaphone, RotateCcw, Scale, ShoppingBag, Truck, Users } from 'lucide-react';
import { cn } from 'cn';
import { Card } from '@/components/ui/card';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { useInsights, useOverview, useProfit } from '@/lib/api/reports-api';
import { InsightsCards } from './InsightsCards';
import { CarriersReport } from './CarriersReport';
import { ProfitCard } from './ProfitCard';
import { CampaignProfitCard, CarrierProfitCard, DailyProfitCard } from './ProfitBreakdownCards';
import { ProductProfitCard } from './ProductProfitCard';
import { ReportSummary } from './ReportSummary';
import { SalesReport } from './SalesReport';
import { OrdersReport } from './OrdersReport';
import { useReportPeriod } from './report-period';

type Section = 'summary' | 'profit' | 'sales' | 'orders' | 'shipping' | 'returns' | 'customers' | 'marketing' | 'stock';

/**
 * One tab per report, in the order a merchant asks (owner, 2026-12-14): am I winning, where does the
 * money go, what sells, where are my orders, shipping, returns, customers, marketing and stock.
 */
const SECTIONS: { id: Section; label: string; icon: typeof Truck }[] = [
  { id: 'summary', label: 'الملخص', icon: LayoutDashboard },
  { id: 'profit', label: 'المكسب والخسارة', icon: Scale },
  { id: 'sales', label: 'المبيعات', icon: ShoppingBag },
  { id: 'orders', label: 'الطلبات', icon: ListChecks },
  { id: 'shipping', label: 'الشحن', icon: Truck },
  { id: 'returns', label: 'المرتجعات', icon: RotateCcw },
  { id: 'customers', label: 'العملاء', icon: Users },
  { id: 'marketing', label: 'التسويق', icon: Megaphone },
  { id: 'stock', label: 'المخزون', icon: Boxes },
];

/** Reports (owner, 2026-11-29; the hub 2026-12-14), counted on the server for any period. */
export function ReportsPanel() {
  const period = useReportPeriod('last_30_days');
  const [section, setSection] = useState<Section>('summary');
  // A failed period shows its reason, never the figures of the period asked before it.
  const ov = useOverview(period.from, period.to);
  const o = ov.error ? null : ov.data;
  const pr = useProfit(period.from, period.to);
  const p = pr.error ? null : pr.data;
  const prevOv = useOverview(period.prevFrom, period.prevTo);
  const prevPr = useProfit(period.prevFrom, period.prevTo);
  const insights = useInsights(period.from, period.to);
  const ins = insights.error ? null : insights.data;
  const fail = ov.error || pr.error || insights.error;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--c-surface)] p-2 rounded-surface border border-[var(--c-line)]">
        <div className="flex flex-wrap items-center gap-1.5">
          {SECTIONS.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={section === t.id}
              onClick={() => setSection(t.id)}
              className={cn(
                'motion-micro px-4 py-2 rounded-control text-xs flex items-center gap-2 cursor-pointer whitespace-nowrap',
                section === t.id ? 'bg-[var(--c-brand)] text-[var(--c-on-brand)]' : 'text-[var(--c-text-2)] hover:bg-[var(--c-brand-soft)] hover:text-[var(--c-brand)]',
              )}
            >
              <t.icon className="w-4 h-4" />
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          {((ov.loading && !o) || (pr.loading && !p) || (insights.loading && !ins)) && <DotsSpinner />}
          {period.picker}
        </div>
      </div>

      {fail && <p className="text-xs text-rose-700">تعذّر تحميل بعض أرقام الفترة: {fail}</p>}

      {o && section === 'summary' && <ReportSummary o={o} p={p} prevO={prevOv.error ? null : prevOv.data} prevP={prevPr.error ? null : prevPr.data} periodLabel={period.label} />}

      {p && section === 'profit' && (
        <>
          <ProfitCard p={p} periodLabel={period.label} />
          <DailyProfitCard days={p.days} />
          <ProductProfitCard products={p.products} />
        </>
      )}

      {o && section === 'sales' && (
        <>
          <SalesReport o={o} />
          {ins && <InsightsCards i={ins} section="payments" />}
        </>
      )}

      {o && section === 'orders' && <OrdersReport o={o} />}

      {o && section === 'shipping' && (
        <>
          <Card icon={Truck} title="جهات الشحن" description="شحنات الفترة لكل جهة ونتيجتها، وما معها للمتجر الآن.">
            <CarriersReport carriers={o.carriers} />
          </Card>
          {p && <CarrierProfitCard carriers={p.carriers} />}
          {ins && <InsightsCards i={ins} section="governorates" />}
        </>
      )}

      {ins && section === 'returns' && <InsightsCards i={ins} section="returns" />}
      {ins && section === 'customers' && <InsightsCards i={ins} section="customers" />}

      {section === 'marketing' && (
        <>
          {p && <CampaignProfitCard campaigns={p.campaigns} />}
          {ins && <InsightsCards i={ins} section="discounts" />}
        </>
      )}

      {ins && section === 'stock' && <InsightsCards i={ins} section="stock" />}
    </div>
  );
}
