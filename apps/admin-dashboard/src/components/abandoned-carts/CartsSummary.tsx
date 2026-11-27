import React from 'react';
import { CalendarDays, ShoppingCart } from 'lucide-react';
import type { DateRange } from 'react-day-picker';
import { Stat } from '@/components/common/ModulePage';
import { FloatingRangeCalendar, formatDateRange } from '@/components/ui/floating-range-calendar';
import { cartValue, type AbandonedCart } from '@/lib/abandoned-carts-store';
import { formatMoney as money } from '@/lib/money';
import { PERIODS, chipCls, type PeriodId } from './carts-config';

type Props = {
  carts: AbandonedCart[];
  period: PeriodId;
  customRange: DateRange | undefined;
  onPeriod: (p: PeriodId) => void;
  onCustomRange: (r: DateRange | undefined) => void;
};

const sum = (list: AbandonedCart[]) => list.reduce((s, c) => s + cartValue(c), 0);

/** Summary of the carts registered in the chosen period, with the period picker. */
export const CartsSummary: React.FC<Props> = ({ carts, period, customRange, onPeriod, onCustomRange }) => {
  const stillAbandoned = carts.filter((c) => c.status === 'abandoned');
  const byWhatsApp = carts.filter((c) => c.status === 'recovered_whatsapp');
  const bySelf = carts.filter((c) => c.status === 'recovered_self');
  const recovered = [...byWhatsApp, ...bySelf];
  const recoveryRate = carts.length ? Math.round((recovered.length / carts.length) * 100) : 0;

  return (
    <section className="motion-enter bg-white rounded-surface border border-[#E2E5EB] shadow-xs p-4 sm:p-5 space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-icon bg-[#F1F5F9] text-[#E60000] flex items-center justify-center shrink-0">
            <ShoppingCart className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#1E2022]">الملخص</h2>
            <p className="text-xs text-[#64748B] mt-0.5">تُحسب الأرقام من كل السلات التي سُجّلت في الفترة المحددة.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {PERIODS.map((p) => (
            <button key={p.id} type="button" onClick={() => onPeriod(p.id)} className={chipCls(period === p.id)}>
              {p.label}
            </button>
          ))}
          <FloatingRangeCalendar
            value={period === 'custom' ? customRange : undefined}
            onApply={(r) => {
              onCustomRange(r);
              onPeriod('custom');
            }}
          >
            <button type="button" className={chipCls(period === 'custom')}>
              <CalendarDays className="w-3.5 h-3.5" />
              {period === 'custom' && customRange?.from ? formatDateRange(customRange) : 'فترة مخصصة'}
            </button>
          </FloatingRangeCalendar>
        </div>
      </header>
      <div className="motion-stagger grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2">
        <Stat label="سلات سُجّلت" value={carts.length} />
        <Stat label="ما زالت متروكة" value={stillAbandoned.length} sub={money(sum(stillAbandoned))} tone="text-amber-600" />
        <Stat label="عادت وتحولت إلى طلب" value={recovered.length} sub={money(sum(recovered))} tone="text-[#BD0000]" />
        <Stat label="نسبة الاسترجاع" value={`${recoveryRate}%`} tone="text-[#BD0000]" />
        <Stat label="عادت بعد رسالة واتساب" value={byWhatsApp.length} sub={money(sum(byWhatsApp))} />
        <Stat label="عادت تلقائيًا" value={bySelf.length} sub={money(sum(bySelf))} />
      </div>
    </section>
  );
};
