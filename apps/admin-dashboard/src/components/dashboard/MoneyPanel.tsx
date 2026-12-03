import { Download } from 'lucide-react';
import { Stat } from '@/components/common/ModulePage';
import { DetailsTable, exportToCsv } from '@/components/data-table';
import { OrderLink } from '@/components/data-table/record-no';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { useMoneyReport, type MoneyEntryRow, type MoneyLine } from '@/lib/api/reports-api';
import { formatMoney } from '@/lib/money';
import { useReportPeriod } from './report-period';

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

const card = 'motion-enter bg-white rounded-surface border border-[#DEE0ED] shadow-xs p-4 sm:p-5 space-y-3';
const timeFmt = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' });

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
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm text-[#252943]">المبالغ</h2>
            <p className="text-xs text-[#252943]">كل مبلغ دخل أو خرج في الفترة من سجل حساب الطلبات، بتاريخ حركته.</p>
          </div>
          <div className="flex items-center gap-2">
            {loading && !m && <DotsSpinner />}
            {period.picker}
          </div>
        </div>
        {error && !m && <p className="text-xs text-[#252943]">{error}</p>}
        {m && (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
            <Stat label="دخل من العملاء" value={formatMoney(m.in)} sub="تحويلات وتحصيل وتعويضات" tone="text-[#252943]" />
            <Stat label="رُد للعملاء" value={formatMoney(m.refunds)} tone="text-[#252943]" />
            <Stat label="رسوم جهات الشحن" value={formatMoney(m.fees)} sub="من التوريدات" />
            <Stat label="الصافي" value={formatMoney(m.net)} />
            <Stat label="ورّدته جهات الشحن" value={formatMoney(m.remitted)} />
          </div>
        )}
      </section>

      {m && (
        <>
          <section className={card}>
            <h3 className="text-sm text-[#252943]">حسب النوع والقناة</h3>
            {m.lines.length === 0 ? (
              <p className="text-xs text-[#252943] text-center py-6">لا توجد حركات مبالغ في هذه الفترة.</p>
            ) : (
              <DetailsTable
                headers={['الحركة', 'القناة', 'العدد', 'المبلغ', 'الرسوم']}
                rows={m.lines.map((l) => [MONEY_KINDS[l.kind] ?? l.kind, l.channel || '-', l.count, formatMoney(l.amount), l.fees ? formatMoney(l.fees) : '-'])}
              />
            )}
          </section>

          <section className={card}>
            <h3 className="text-sm text-[#252943]">الأرصدة مع جهات الشحن الآن</h3>
            {m.carriers.length === 0 ? (
              <p className="text-xs text-[#252943] text-center py-6">لا توجد مبالغ مع جهات الشحن الآن.</p>
            ) : (
              <DetailsTable
                headers={['جهة الشحن', 'معها للمتجر', 'مستحق لها', 'رصيد مدفوع مقدمًا']}
                rows={m.carriers.map((c) => [c.name, formatMoney(c.held), c.owed ? formatMoney(c.owed) : '-', c.balance ? formatMoney(c.balance) : '-'])}
              />
            )}
          </section>

          <section className={card}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm text-[#252943]">الحركات ({m.entries.length})</h3>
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
                className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-2 rounded-control text-xs bg-white border border-[#33A4FA] text-[#252943] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Download className="w-3.5 h-3.5" />
                تصدير كل الحركات
              </button>
            </div>
            {m.entries.length > 0 && (
              <DetailsTable
                headers={['الوقت', 'الطلب', 'الحركة', 'القناة', 'المبلغ']}
                rows={m.entries
                  .slice(0, 30)
                  .map((e) => [
                    <span className="text-[#252943]">{timeFmt.format(new Date(e.at))}</span>,
                    <OrderLink orderNumber={e.orderNumber} />,
                    MONEY_KINDS[e.kind] ?? e.kind,
                    e.channel || '-',
                    <span className={e.kind === 'refund' ? 'text-[#252943]' : 'text-[#252943]'}>{formatMoney(e.amount)}</span>,
                  ])}
              />
            )}
            {m.entries.length > 30 && <p className="text-[11px] text-[#252943] text-center">يظهر هنا أحدث 30 حركة، والملف يحتوي على كل حركات الفترة.</p>}
          </section>
        </>
      )}
    </div>
  );
}
