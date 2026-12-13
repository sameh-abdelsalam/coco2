import { Calendar as CalendarIcon } from 'lucide-react';
import type { DateRange } from 'react-day-picker';
import { cn } from 'cn';
import { FloatingRangeCalendar, sideLabel } from '@/components/ui/floating-range-calendar';
import { PERIOD_PRESETS } from './orders-list-config';

const chipClass = (active: boolean) =>
  cn(
    'motion-micro px-2.5 py-1 text-xs font-bold rounded-control cursor-pointer',
    active
      ? 'bg-[var(--c-brand)] text-[var(--c-on-brand)] border border-[var(--c-brand)] shadow-xs'
      : 'bg-[var(--c-surface)] text-[var(--c-text)] hover:bg-[var(--c-surface)]/80 border border-[var(--c-line)]',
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
      <span className="text-[11px] font-bold text-[var(--c-text-2)] ml-1">تحديد الفترة:</span>
      {PERIOD_PRESETS.map((preset) => (
        <button key={preset.id} type="button" onClick={() => onPreset(preset.id)} className={chipClass(period === preset.id)}>
          {preset.label}
        </button>
      ))}
      <FloatingRangeCalendar value={period === 'custom' ? range : undefined} onApply={onCustom}>
        {(side, day) => (
          <button type="button" className={cn(chipClass(period === 'custom'), 'flex items-center gap-1.5')}>
            <CalendarIcon className="w-3.5 h-3.5" />
            <span>{sideLabel(side, day)}</span>
          </button>
        )}
      </FloatingRangeCalendar>
    </>
  );
}
