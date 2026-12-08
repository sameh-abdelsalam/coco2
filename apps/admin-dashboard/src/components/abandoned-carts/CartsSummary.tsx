import React from 'react';
import { Card } from '@/components/ui/card';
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
    <Card
      icon={ShoppingCart}
      title="الملخص"
      description="تُحسب الأرقام من كل السلات التي سُجّلت في الفترة المحددة، و«الكل» يعني آخر 12 شهرًا."
      aside={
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
      }
    >
      <div className="motion-stagger grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2">
        <Stat label="سلات سُجّلت" value={total} />
        <Stat label="ما زالت متروكة" value={total - recovered} sub={money(stats?.stillAbandonedValue ?? 0)} tone="text-amber-600" />
        <Stat label="عادت وتحولت إلى طلب" value={recovered} sub={money((stats?.recoveredWhatsappValue ?? 0) + (stats?.recoveredSelfValue ?? 0))} tone="text-[#0B5E3B]" />
        <Stat label="نسبة الاسترجاع" value={`${recoveryRate}%`} tone="text-[#0B5E3B]" />
        <Stat label="عادت بعد رسالة واتساب" value={byWhatsApp} sub={money(stats?.recoveredWhatsappValue ?? 0)} />
        <Stat label="عادت تلقائيًا" value={bySelf} sub={money(stats?.recoveredSelfValue ?? 0)} />
      </div>
    </Card>
  );
};
