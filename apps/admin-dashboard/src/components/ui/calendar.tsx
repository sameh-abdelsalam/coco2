import * as React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DayPicker } from 'react-day-picker';
import { cn } from 'cn';

export type CalendarProps = React.ComponentProps<typeof DayPicker>;

function Calendar({ className, classNames, showOutsideDays = true, ...props }: CalendarProps) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn('p-3 bg-white', className)}
      classNames={{
        months: 'flex flex-col sm:flex-row gap-4',
        month: 'space-y-3',
        month_caption: 'flex justify-center pt-1 pb-1 relative items-center',
        caption_label: 'text-xs font-bold text-[#000000]',
        dropdowns: 'flex justify-center items-center gap-1.5',
        dropdown:
          'text-xs font-bold text-[#000000] bg-[#F2F2F2] hover:bg-white border border-[#1ED760] rounded-control px-2 py-1 cursor-pointer focus:outline-none focus:border-[#1ED760]',
        months_dropdown:
          'text-xs font-bold text-[#000000] bg-[#F2F2F2] hover:bg-white border border-[#1ED760] rounded-control px-2 py-1 cursor-pointer focus:outline-none focus:border-[#1ED760]',
        years_dropdown:
          'text-xs font-bold text-[#000000] bg-[#F2F2F2] hover:bg-white border border-[#1ED760] rounded-control px-2 py-1 cursor-pointer focus:outline-none focus:border-[#1ED760]',
        nav: 'space-x-1 flex items-center',
        button_previous:
          'h-7 w-7 bg-transparent p-0 opacity-70 hover:opacity-100 rounded-icon hover:bg-[#F2F2F2] text-[#000000] flex items-center justify-center motion-micro cursor-pointer absolute start-1',
        button_next:
          'h-7 w-7 bg-transparent p-0 opacity-70 hover:opacity-100 rounded-icon hover:bg-[#F2F2F2] text-[#000000] flex items-center justify-center motion-micro cursor-pointer absolute end-1',
        month_grid: 'w-full border-collapse space-y-1',
        weekdays: 'flex',
        weekday: 'text-[#000000] rounded-icon w-8 font-normal text-[11px] text-center',
        week: 'flex w-full mt-1.5',
        weeks: 'space-y-1',
        day: 'relative p-0 text-center text-xs focus-within:relative focus-within:z-20',
        day_button: 'h-8 w-8 p-0 font-normal rounded-icon motion-micro text-[#000000] text-xs flex items-center justify-center cursor-pointer hover:bg-[#F2F2F2]',
        today: '[&>button]:font-bold [&>button]:ring-1 [&>button]:ring-inset [&>button]:ring-[#1ED760]',
        selected: '[&:not(.range-mid)>button]:!bg-[#1DB954] [&:not(.range-mid)>button]:!text-[#000000] [&:not(.range-mid)>button]:font-bold',
        range_start: 'bg-[#1DB954] rounded-r-icon [&>button]:!bg-[#1DB954] [&>button]:!text-[#000000]',
        range_end: 'bg-[#1DB954] rounded-l-icon [&>button]:!bg-[#1DB954] [&>button]:!text-[#000000]',
        range_middle: 'range-mid bg-[#F2F2F2] [&>button]:!bg-transparent [&>button]:!text-[#000000] [&>button]:font-normal [&>button]:hover:!bg-[#F2F2F2]',
        outside: 'text-[#000000] opacity-40',
        disabled: 'text-[#000000] opacity-50 cursor-not-allowed',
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
