import { Banknote, Download, Layers, Truck } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Stat } from '@/components/common/ModulePage';
import { DetailsTable, exportToCsv } from '@/components/data-table';
import { OrderLink } from '@/components/data-table/record-no';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { useMoneyReport, type MoneyEntryRow, type MoneyLine } from '@/lib/api/reports-api';
import { formatMoney } from '@/lib/money';
import { useReportPeriod } from './report-period';
import { cairoFormat } from '@/lib/order-dates';
import { DateLines } from '@/components/common/DateLines';

/** What each ledger movement means, in the merchant's words. */
export const MONEY_KINDS: Record<MoneyLine['kind'], string> = {
  transfer: 'تحويل من العميل',
  cod_collected: 'تحصيل عند الاستلام',
  refund: 'رد مبلغ للعميل',
  remittance: 'توريد من جهة الشحن',
  compensation: 'تعويض من جهة الشحن',
  credit: 'رصيد من قطع مرتجعة',
  charge: 'مبلغ على العميل من حالة مرتجع',
};

const timeFmt = cairoFormat({ day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' });

/**
 * The financial report (owner, 2026-11-29), from the orders' money ledger: what came in and went
 * out in the period by kind and channel, the net after carrier fees, what each carrier holds or
 * is owed now, and every movement as a CSV.
 */
export function MoneyPanel() {
  const period = useReportPeriod('this_month');
  const { data, error, loading } = useMoneyReport(period.from, period.to);
  // A failed period shows its reason, never the money of the period asked before it.
  const m = error ? null : data;
  return (
    <div className="space-y-3">
      <Card
        icon={Banknote}
        title="المبالغ"
        description="كل مبلغ دخل أو خرج في الفترة من سجل حساب الطلبات، بتاريخ حركته."
        bodyClassName="p-4 sm:p-5 space-y-3"
        aside={
          <div className="flex items-center gap-2">
            {loading && !m && <DotsSpinner />}
            {period.picker}
          </div>
        }
      >
        {error && !m && <p className="text-xs text-rose-700">{error}</p>}
        {m && (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
            <Stat label="دخل من العملاء" value={formatMoney(m.in)} sub="تحويلات وتحصيل وتعويضات" tone="text-[var(--c-brand)]" />
            <Stat label="رُد للعملاء" value={formatMoney(m.refunds)} tone="text-rose-700" />
            <Stat label="رسوم جهات الشحن" value={formatMoney(m.fees)} sub="من التوريدات" />
            <Stat label="الصافي" value={formatMoney(m.net)} />
            <Stat label="ورّدته جهات الشحن" value={formatMoney(m.remitted)} />
          </div>
        )}
      </Card>

      {m && (
        <>
          <Card icon={Layers} title="حسب النوع والقناة" description="إجمالي كل نوع حركة وكل قناة دفع في الفترة." bodyClassName="p-4 sm:p-5 space-y-3">
            {m.lines.length === 0 ? (
              <p className="text-xs text-[var(--c-muted)] text-center py-6">لا توجد حركات مبالغ في هذه الفترة.</p>
            ) : (
              <DetailsTable
                headers={['الحركة', 'القناة', 'العدد', 'المبلغ', 'الرسوم']}
                rows={m.lines.map((l) => [MONEY_KINDS[l.kind] ?? l.kind, l.channel || '-', l.count, formatMoney(l.amount), l.fees ? formatMoney(l.fees) : '-'])}
              />
            )}
          </Card>

          <Card icon={Truck} title="الأرصدة مع جهات الشحن الآن" description="ما مع كل جهة شحن للمتجر الآن، وما هو مستحق لها." bodyClassName="p-4 sm:p-5 space-y-3">
            {m.carriers.length === 0 ? (
              <p className="text-xs text-[var(--c-muted)] text-center py-6">لا توجد مبالغ مع جهات الشحن الآن.</p>
            ) : (
              <DetailsTable
                headers={['جهة الشحن', 'معها للمتجر', 'مستحق لها', 'رصيد مدفوع مقدمًا']}
                rows={m.carriers.map((c) => [c.name, formatMoney(c.held), c.owed ? formatMoney(c.owed) : '-', c.balance ? formatMoney(c.balance) : '-'])}
              />
            )}
          </Card>

          <Card
            icon={Download}
            title={`الحركات (${m.entries.length})`}
            description={
              m.entriesCapped
                ? 'كل حركة مبلغ في الفترة على حدة. يظهر هنا أحدث 30 حركة، وملف التصدير يحتوي أحدث 5000 حركة فقط لأن حركات الفترة أكثر من ذلك.'
                : 'كل حركة مبلغ في الفترة على حدة. يظهر هنا أحدث 30 حركة، وملف التصدير يحتوي عليها كلها.'
            }
            bodyClassName="p-4 sm:p-5 space-y-3"
            aside={
              <button
                type="button"
                disabled={m.entries.length === 0}
                onClick={() =>
                  exportToCsv<MoneyEntryRow>(
                    m.entries,
                    [
                      { header: 'الوقت', value: (e) => e.at },
                      { header: 'الطلب', value: (e) => e.orderNumber },
                      { header: 'الحركة', value: (e) => MONEY_KINDS[e.kind] ?? e.kind },
                      { header: 'القناة', value: (e) => e.channel },
                      { header: 'المبلغ', value: (e) => e.amount },
                      { header: 'الرسوم', value: (e) => e.fee },
                      { header: 'رقم العملية', value: (e) => e.reference },
                      { header: 'بواسطة', value: (e) => e.by },
                    ],
                    `money-${m.from}-${m.to}`,
                  )
                }
                className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-2 rounded-control text-xs bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-[var(--c-text)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Download className="w-3.5 h-3.5" />
                تصدير كل الحركات
              </button>
            }
          >
            {m.entries.length === 0 ? (
              <p className="text-xs text-[var(--c-muted)] text-center py-6">لا توجد حركات مبالغ في هذه الفترة.</p>
            ) : (
              <DetailsTable
                headers={['الوقت', 'الطلب', 'الحركة', 'القناة', 'المبلغ']}
                rows={m.entries.slice(0, 30).map((e) => [
                  <span className="text-[var(--c-text-2)]">
                    <DateLines text={timeFmt.format(new Date(e.at))} />
                  </span>,
                  <OrderLink orderNumber={e.orderNumber} />,
                  MONEY_KINDS[e.kind] ?? e.kind,
                  e.channel || '-',
                  <span className={e.kind === 'refund' ? 'text-rose-700' : 'text-[var(--c-text)]'}>{formatMoney(e.amount)}</span>,
                ])}
              />
            )}
          </Card>
        </>
      )}
    </div>
  );
}
