import { useState } from 'react';
import { CalendarDays } from 'lucide-react';
import type { DateRange } from 'react-day-picker';
import { chipCls } from '@/components/common/form';
import { FloatingRangeCalendar, formatDateRange } from '@/components/ui/floating-range-calendar';
import { isoDay } from '@/lib/api/reports-api';

type Preset = 'today' | 'last_7_days' | 'last_30_days' | 'this_month' | 'custom';

const PRESETS: { id: Exclude<Preset, 'custom'>; label: string }[] = [
  { id: 'today', label: 'اليوم' },
  { id: 'last_7_days', label: 'آخر 7 أيام' },
  { id: 'last_30_days', label: 'آخر 30 يومًا' },
  { id: 'this_month', label: 'هذا الشهر' },
];

function rangeOf(p: Exclude<Preset, 'custom'>): { from: string; to: string } {
  const today = new Date();
  const start = new Date(today);
  if (p === 'last_7_days') start.setDate(today.getDate() - 6);
  if (p === 'last_30_days') start.setDate(today.getDate() - 29);
  if (p === 'this_month') start.setDate(1);
  return { from: isoDay(start), to: isoDay(today) };
}

/** The period of the figures: preset chips and the shared floating calendar (as in the abandoned carts summary). */
export function useReportPeriod(initial: Exclude<Preset, 'custom'> = 'last_30_days') {
  const [preset, setPreset] = useState<Preset>(initial);
  const [custom, setCustom] = useState<DateRange | undefined>();
  const range = preset === 'custom' && custom?.from ? { from: isoDay(custom.from), to: isoDay(custom.to ?? custom.from) } : rangeOf(preset === 'custom' ? initial : preset);
  const label = preset === 'custom' ? formatDateRange(custom) : PRESETS.find((p) => p.id === preset)?.label ?? '';
  const picker = (
    <div className="flex flex-wrap items-center gap-1.5">
      {PRESETS.map((p) => (
        <button key={p.id} type="button" onClick={() => setPreset(p.id)} className={chipCls(preset === p.id)}>
          {p.label}
        </button>
      ))}
      <FloatingRangeCalendar
        value={preset === 'custom' ? custom : undefined}
        onApply={(r) => {
          setCustom(r);
          setPreset('custom');
        }}
      >
        <button type="button" className={chipCls(preset === 'custom')}>
          <CalendarDays className="w-3.5 h-3.5" />
          {preset === 'custom' && custom ? formatDateRange(custom) : 'فترة محددة'}
        </button>
      </FloatingRangeCalendar>
    </div>
  );
  return { ...range, label, picker };
}
