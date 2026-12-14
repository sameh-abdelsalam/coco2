import { useState } from 'react';
import { CalendarDays } from 'lucide-react';
import type { DateRange } from 'react-day-picker';
import { chipCls } from '@/components/common/form';
import { FloatingRangeCalendar, formatDateRange, sideLabel } from '@/components/ui/floating-range-calendar';
import { isoDay } from '@/lib/api/reports-api';
import { todayISO } from '@/lib/order-dates';
import { previousRange } from './report-day';

type Preset = 'today' | 'last_7_days' | 'last_30_days' | 'this_month' | 'custom';

const PRESETS: { id: Exclude<Preset, 'custom'>; label: string }[] = [
  { id: 'today', label: 'اليوم' },
  { id: 'last_7_days', label: 'آخر 7 أيام' },
  { id: 'last_30_days', label: 'آخر 30 يومًا' },
  { id: 'this_month', label: 'هذا الشهر' },
];

/**
 * A preset on Cairo's calendar (the store's days, as the server counts them), whatever time zone
 * the device is set to: a device on UTC opened at 1 a.m. Cairo time used to ask for yesterday.
 */
function rangeOf(p: Exclude<Preset, 'custom'>): { from: string; to: string } {
  const to = todayISO();
  const [y, m, d] = to.split('-').map(Number);
  const back = p === 'last_7_days' ? 6 : p === 'last_30_days' ? 29 : 0;
  const start = new Date(Date.UTC(y, m - 1, p === 'this_month' ? 1 : d - back));
  return { from: start.toISOString().slice(0, 10), to };
}

/** The period of the figures: preset chips and the shared floating calendar (as in the abandoned carts summary). */
export function useReportPeriod(initial: Exclude<Preset, 'custom'> = 'last_30_days') {
  const [preset, setPreset] = useState<Preset>(initial);
  const [custom, setCustom] = useState<DateRange | undefined>();
  const range = preset === 'custom' && custom?.from ? { from: isoDay(custom.from), to: isoDay(custom.to ?? custom.from) } : rangeOf(preset === 'custom' ? initial : preset);
  const label = preset === 'custom' ? formatDateRange(custom) : (PRESETS.find((p) => p.id === preset)?.label ?? '');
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
        {(side, day) => (
          <button type="button" className={chipCls(preset === 'custom')}>
            <CalendarDays className="w-3.5 h-3.5" />
            {sideLabel(side, day)}
          </button>
        )}
      </FloatingRangeCalendar>
    </div>
  );
  const prev = previousRange(range.from, range.to);
  return { ...range, prevFrom: prev.from, prevTo: prev.to, label, picker };
}
