import * as React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DayPicker } from 'react-day-picker';
import { cn } from 'cn';

export type CalendarProps = React.ComponentProps<typeof DayPicker>;

function Calendar({ className, classNames, showOutsideDays = true, ...props }: CalendarProps) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn('relative p-3 bg-white', className)}
      classNames={{
        months: 'flex flex-col sm:flex-row gap-4',
        month: 'space-y-3',
        month_caption: 'flex justify-center items-center h-8 px-10',
        caption_label: 'text-xs font-bold text-[#333333]',
        dropdowns: 'flex justify-center items-center gap-1.5',
        dropdown:
          'text-xs font-bold text-[#333333] bg-[#EAF7F0] hover:bg-white border border-[#A8A8A8] rounded-control px-2 py-1 cursor-pointer focus:outline-none focus:border-[#0F9D58]',
        months_dropdown:
          'text-xs font-bold text-[#333333] bg-[#EAF7F0] hover:bg-white border border-[#A8A8A8] rounded-control px-2 py-1 cursor-pointer focus:outline-none focus:border-[#0F9D58]',
        years_dropdown:
          'text-xs font-bold text-[#333333] bg-[#EAF7F0] hover:bg-white border border-[#A8A8A8] rounded-control px-2 py-1 cursor-pointer focus:outline-none focus:border-[#0F9D58]',
        // The arrows sit in their own row over the month name, one at each end, always shown.
        nav: 'absolute inset-x-3 top-3 z-10 flex items-center justify-between h-8 pointer-events-none',
        button_previous:
          'pointer-events-auto h-8 w-8 p-0 bg-white border border-[#C8C8C8] rounded-icon hover:bg-[#EAF7F0] text-[#333333] flex items-center justify-center motion-micro cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
        button_next:
          'pointer-events-auto h-8 w-8 p-0 bg-white border border-[#C8C8C8] rounded-icon hover:bg-[#EAF7F0] text-[#333333] flex items-center justify-center motion-micro cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
        month_grid: 'w-full border-collapse space-y-1',
        weekdays: 'flex',
        weekday: 'text-[#555555] rounded-icon w-10 font-normal text-[11px] text-center',
        week: 'flex w-full mt-1.5',
        weeks: 'space-y-1',
        day: 'relative p-0 text-center text-xs focus-within:relative focus-within:z-20',
        day_button: 'h-10 w-10 p-0 font-normal rounded-icon motion-micro text-[#333333] text-xs flex items-center justify-center cursor-pointer hover:bg-[#EAF7F0]',
        today: '[&>button]:font-bold [&>button]:ring-1 [&>button]:ring-inset [&>button]:ring-[#0F9D58]',
        selected: '[&:not(.range-mid)>button]:!bg-[#0F9D58] [&:not(.range-mid)>button]:!text-white [&:not(.range-mid)>button]:font-bold',
        range_start: 'bg-[#EAF7F0] rounded-r-icon [&>button]:!bg-[#0F9D58] [&>button]:!text-white',
        range_end: 'bg-[#EAF7F0] rounded-l-icon [&>button]:!bg-[#0F9D58] [&>button]:!text-white',
        range_middle: 'range-mid bg-[#EAF7F0] [&>button]:!bg-transparent [&>button]:!text-[#0B5E3B] [&>button]:font-normal [&>button]:hover:!bg-[#D1EEDC]',
        outside: 'text-[#737373] opacity-40',
        disabled: 'text-[#737373] opacity-50 cursor-not-allowed',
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
