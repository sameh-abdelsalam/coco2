import * as React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DayPicker } from 'react-day-picker';
import { cn } from 'cn';

export type CalendarProps = React.ComponentProps<typeof DayPicker>;

function Calendar({ className, classNames, showOutsideDays = true, ...props }: CalendarProps) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn('relative p-3 bg-[var(--c-surface)]', className)}
      classNames={{
        months: 'flex flex-col sm:flex-row gap-4',
        month: 'space-y-3',
        month_caption: 'flex justify-center items-center h-8 px-10',
        caption_label: 'text-xs font-bold text-[var(--c-text)]',
        dropdowns: 'flex justify-center items-center gap-1.5',
        dropdown:
          'text-xs font-bold text-[var(--c-text)] bg-[var(--c-brand-soft)] hover:bg-[var(--c-surface)] border border-[var(--c-line-strong)] rounded-control px-2 py-1 cursor-pointer focus:outline-none focus:border-[var(--c-brand)]',
        months_dropdown:
          'text-xs font-bold text-[var(--c-text)] bg-[var(--c-brand-soft)] hover:bg-[var(--c-surface)] border border-[var(--c-line-strong)] rounded-control px-2 py-1 cursor-pointer focus:outline-none focus:border-[var(--c-brand)]',
        years_dropdown:
          'text-xs font-bold text-[var(--c-text)] bg-[var(--c-brand-soft)] hover:bg-[var(--c-surface)] border border-[var(--c-line-strong)] rounded-control px-2 py-1 cursor-pointer focus:outline-none focus:border-[var(--c-brand)]',
        // The arrows sit in their own row over the month name, one at each end, always shown.
        nav: 'absolute inset-x-3 top-3 z-10 flex items-center justify-between h-8 pointer-events-none',
        button_previous:
          'pointer-events-auto h-8 w-8 p-0 bg-[var(--c-surface)] border border-[var(--c-line)] rounded-icon hover:bg-[var(--c-brand-soft)] text-[var(--c-text)] flex items-center justify-center motion-micro cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
        button_next:
          'pointer-events-auto h-8 w-8 p-0 bg-[var(--c-surface)] border border-[var(--c-line)] rounded-icon hover:bg-[var(--c-brand-soft)] text-[var(--c-text)] flex items-center justify-center motion-micro cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
        month_grid: 'w-full border-collapse space-y-1',
        weekdays: 'flex',
        weekday: 'text-[var(--c-text-2)] rounded-icon w-10 font-normal text-[11px] text-center',
        week: 'flex w-full mt-1.5',
        weeks: 'space-y-1',
        day: 'relative p-0 text-center text-xs focus-within:relative focus-within:z-20',
        day_button:
          'h-10 w-10 p-0 font-normal rounded-icon motion-micro text-[var(--c-text)] text-xs flex items-center justify-center cursor-pointer hover:bg-[var(--c-brand-soft)]',
        today: '[&>button]:font-bold [&>button]:ring-1 [&>button]:ring-inset [&>button]:ring-[var(--c-brand)]',
        selected: '[&:not(.range-mid)>button]:!bg-[var(--c-brand)] [&:not(.range-mid)>button]:!text-[var(--c-on-brand)] [&:not(.range-mid)>button]:font-bold',
        range_start: 'bg-[var(--c-brand-soft)] rounded-r-icon [&>button]:!bg-[var(--c-brand)] [&>button]:!text-[var(--c-on-brand)]',
        range_end: 'bg-[var(--c-brand-soft)] rounded-l-icon [&>button]:!bg-[var(--c-brand)] [&>button]:!text-[var(--c-on-brand)]',
        range_middle:
          'range-mid bg-[var(--c-brand-soft)] [&>button]:!bg-transparent [&>button]:!text-[var(--c-brand)] [&>button]:font-normal [&>button]:hover:!bg-[var(--c-brand-soft)]',
        outside: 'text-[var(--c-muted)] opacity-40',
        disabled: 'text-[var(--c-muted)] opacity-50 cursor-not-allowed',
        hidden: 'invisible',
        ...classNames,
      }}
      components={{
        // Previous sits at the start and next at the end, so in RTL the arrows turn round and
        // always point the way the months move.
        Chevron: ({ orientation }) => {
          if (orientation === 'left') {
            return <ChevronLeft className="h-4 w-4 rtl:rotate-180" />;
          }
          return <ChevronRight className="h-4 w-4 rtl:rotate-180" />;
        },
      }}
      {...props}
    />
  );
}
Calendar.displayName = 'Calendar';

export { Calendar };
