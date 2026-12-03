import { Calendar as CalendarIcon } from 'lucide-react';
import type { DateRange } from 'react-day-picker';
import { cn } from 'cn';
import { FloatingRangeCalendar, formatDateRange } from '@/components/ui/floating-range-calendar';
import { PERIOD_PRESETS } from './orders-list-config';

const chipClass = (active: boolean) =>
  cn(
    'px-2.5 py-1 text-xs font-bold rounded-control transition cursor-pointer',
    active ? 'bg-[#1DB954] text-[#000000] border border-[#1DB954] shadow-xs' : 'bg-white text-[#000000] hover:bg-white/80 border border-[#D4D4D4]',
  );

/** Options panel of the orders period filter: preset chips plus a custom range in the floating calendar. */
export function OrderPeriodPanel({
  period,
  range,
  onPreset,
  onCustom,
}: {
  period: string;
  range: DateRange | undefined;
  onPreset: (id: string) => void;
  onCustom: (range: DateRange | undefined) => void;
}) {
  return (
    <>
      <span className="text-[11px] font-bold text-[#000000] ml-1">تحديد الفترة:</span>
      {PERIOD_PRESETS.map((preset) => (
        <button key={preset.id} type="button" onClick={() => onPreset(preset.id)} className={chipClass(period === preset.id)}>
          {preset.label}
        </button>
      ))}
      <FloatingRangeCalendar value={period === 'custom' ? range : undefined} onApply={onCustom}>
        <button type="button" className={cn(chipClass(period === 'custom'), 'flex items-center gap-1.5')}>
          <CalendarIcon className="w-3.5 h-3.5" />
          <span>{period === 'custom' && range?.from ? formatDateRange(range) : 'فترة مخصصة'}</span>
        </button>
      </FloatingRangeCalendar>
    </>
  );
}
