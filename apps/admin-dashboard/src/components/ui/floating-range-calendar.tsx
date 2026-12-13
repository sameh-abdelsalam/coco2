import * as React from 'react';
import { format } from 'date-fns';
import { arSA } from 'date-fns/locale';
import type { DateRange, Matcher } from 'react-day-picker';

import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

/** date-fns' short Arabic month names end in a tatweel (U+0640); CoCo Orders never shows one. */
const formatDay = (d: Date, pattern: string) => format(d, pattern, { locale: arSA }).replace(/\u0640/g, '');

export function formatDateRange(r: DateRange | undefined, pattern = 'd MMM') {
  if (!r?.from) return '';
  const from = formatDay(r.from, pattern);
  if (!r.to || r.to.getTime() === r.from.getTime()) return from;
  return `${from} - ${formatDay(r.to, pattern)}`;
}

export type RangeSide = 'from' | 'to';

/** The trigger's words: «من» or «إلى», then the chosen day when there is one. */
export const sideLabel = (side: RangeSide, day: string) => `${side === 'from' ? 'من' : 'إلى'}${day ? ` ${day}` : ''}`;

export interface FloatingRangeCalendarProps {
  /** One trigger per end («من», «إلى»), rendered with asChild; day is the chosen day written out, '' before one is chosen. */
  children: (side: RangeSide, day: string) => React.ReactElement;
  value?: DateRange;
  onApply: (range: DateRange) => void;
  /** How the chosen day is written on its trigger. */
  pattern?: string;
  align?: 'start' | 'center' | 'end';
  allowFuture?: boolean;
}

/**
 * The single floating date picker of the dashboard (owner, 2026-12-10): every period is two
 * pickers, «من» for its first day and «إلى» for its last, each its own floating calendar.
 * Picking a day applies at once; a «من» after the chosen «إلى» moves «إلى» to the same day.
 */
export function FloatingRangeCalendar(props: FloatingRangeCalendarProps) {
  return (
    <>
      <DayPicker side="from" {...props} />
      <DayPicker side="to" {...props} />
    </>
  );
}

function DayPicker({ side, children, value, onApply, pattern = 'd MMM', align = 'start', allowFuture = false }: FloatingRangeCalendarProps & { side: RangeSide }) {
  const [open, setOpen] = React.useState(false);
  const day = side === 'from' ? value?.from : (value?.to ?? value?.from);
  const disabled: Matcher[] = [];
  if (!allowFuture) disabled.push({ after: new Date() });
  if (side === 'to' && value?.from) disabled.push({ before: value.from });

  const pick = (d: Date | undefined) => {
    if (!d) return;
    const from = side === 'from' ? d : (value?.from ?? d);
    const to = side === 'to' ? d : (value?.to ?? d);
    onApply({ from, to: to < from ? from : to });
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children(side, day ? formatDay(day, pattern) : '')}</PopoverTrigger>
      <PopoverContent align={align} sideOffset={6} collisionPadding={12} className="w-auto p-0 rounded-container overflow-hidden">
        <div className="px-3 py-2 border-b border-[var(--c-line)] bg-[var(--c-brand-soft)]">
          <span className="text-xs font-bold text-[var(--c-text)]">{side === 'from' ? 'اختر يوم البداية' : 'اختر يوم النهاية'}</span>
        </div>
        <Calendar mode="single" locale={arSA} numerals="latn" dir="rtl" selected={day} onSelect={pick} defaultMonth={day} disabled={disabled} className="p-3" />
      </PopoverContent>
    </Popover>
  );
}
