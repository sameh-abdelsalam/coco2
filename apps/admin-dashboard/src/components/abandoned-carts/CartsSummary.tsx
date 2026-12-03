import React from 'react';
import { CalendarDays, ShoppingCart } from 'lucide-react';
import type { DateRange } from 'react-day-picker';
import { Stat } from '@/components/common/ModulePage';
import { FloatingRangeCalendar, formatDateRange } from '@/components/ui/floating-range-calendar';
import type { CartStats } from '@/lib/abandoned-carts-store';
import { formatMoney as money } from '@/lib/money';
import { PERIODS, type PeriodId } from './carts-config';
import { chipCls } from '@/components/common/form';

type Props = {
  /** The report of the period from the server; null while it loads. */
  stats: CartStats | null;
  period: PeriodId;
  customRange: DateRange | undefined;
  onPeriod: (p: PeriodId) => void;
  onCustomRange: (r: DateRange | undefined) => void;
};

/** Summary of the carts registered in the chosen period, with the period picker. */
export const CartsSummary: React.FC<Props> = ({ stats, period, customRange, onPeriod, onCustomRange }) => {
  const total = stats?.abandoned ?? 0;
  const byWhatsApp = stats?.recoveredWhatsapp ?? 0;
  const bySelf = stats?.recoveredSelf ?? 0;
  const recovered = byWhatsApp + bySelf;
  const recoveryRate = total ? Math.round((recovered / total) * 100) : 0;

  return (
    <section className="motion-enter bg-white rounded-surface border border-[#DEE0ED] shadow-xs p-4 sm:p-5 space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-icon bg-[#252943] text-[#C9E825] flex items-center justify-center shrink-0">
            <ShoppingCart className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#252943]">الملخص</h2>
            <p className="text-xs text-[#252943] mt-0.5">تُحسب الأرقام من كل السلات التي سُجّلت في الفترة المحددة.</p>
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
        <Stat label="سلات سُجّلت" value={total} />
        <Stat label="ما زالت متروكة" value={total - recovered} sub={money(stats?.stillAbandonedValue ?? 0)} tone="text-[#252943]" />
        <Stat label="عادت وتحولت إلى طلب" value={recovered} sub={money((stats?.recoveredWhatsappValue ?? 0) + (stats?.recoveredSelfValue ?? 0))} tone="text-[#252943]" />
        <Stat label="نسبة الاسترجاع" value={`${recoveryRate}%`} tone="text-[#252943]" />
        <Stat label="عادت بعد رسالة واتساب" value={byWhatsApp} sub={money(stats?.recoveredWhatsappValue ?? 0)} />
        <Stat label="عادت تلقائيًا" value={bySelf} sub={money(stats?.recoveredSelfValue ?? 0)} />
      </div>
    </section>
  );
};
