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
        caption_label: 'text-xs font-bold text-[#252943]',
        dropdowns: 'flex justify-center items-center gap-1.5',
        dropdown:
          'text-xs font-bold text-[#252943] bg-[#F1F2F8] hover:bg-white border border-[#33A4FA] rounded-control px-2 py-1 cursor-pointer focus:outline-none focus:border-[#C9E825]',
        months_dropdown:
          'text-xs font-bold text-[#252943] bg-[#F1F2F8] hover:bg-white border border-[#33A4FA] rounded-control px-2 py-1 cursor-pointer focus:outline-none focus:border-[#C9E825]',
        years_dropdown:
          'text-xs font-bold text-[#252943] bg-[#F1F2F8] hover:bg-white border border-[#33A4FA] rounded-control px-2 py-1 cursor-pointer focus:outline-none focus:border-[#C9E825]',
        nav: 'space-x-1 flex items-center',
        button_previous:
          'h-7 w-7 bg-transparent p-0 opacity-70 hover:opacity-100 rounded-icon hover:bg-[#F1F2F8] text-[#252943] flex items-center justify-center motion-micro cursor-pointer absolute start-1',
        button_next:
          'h-7 w-7 bg-transparent p-0 opacity-70 hover:opacity-100 rounded-icon hover:bg-[#F1F2F8] text-[#252943] flex items-center justify-center motion-micro cursor-pointer absolute end-1',
        month_grid: 'w-full border-collapse space-y-1',
        weekdays: 'flex',
        weekday: 'text-[#252943] rounded-icon w-8 font-normal text-[11px] text-center',
        week: 'flex w-full mt-1.5',
        weeks: 'space-y-1',
        day: 'relative p-0 text-center text-xs focus-within:relative focus-within:z-20',
        day_button: 'h-8 w-8 p-0 font-normal rounded-icon motion-micro text-[#252943] text-xs flex items-center justify-center cursor-pointer hover:bg-[#F1F2F8]',
        today: '[&>button]:font-bold [&>button]:ring-1 [&>button]:ring-inset [&>button]:ring-[#C9E825]',
        selected: '[&:not(.range-mid)>button]:!bg-[#3A4EFB] [&:not(.range-mid)>button]:!text-white [&:not(.range-mid)>button]:font-bold',
        range_start: 'bg-[#3A4EFB] rounded-r-icon [&>button]:!bg-[#3A4EFB] [&>button]:!text-white',
        range_end: 'bg-[#3A4EFB] rounded-l-icon [&>button]:!bg-[#3A4EFB] [&>button]:!text-white',
        range_middle: 'range-mid bg-[#F1F2F8] [&>button]:!bg-transparent [&>button]:!text-[#252943] [&>button]:font-normal [&>button]:hover:!bg-[#F1F2F8]',
        outside: 'text-[#252943] opacity-40',
        disabled: 'text-[#252943] opacity-50 cursor-not-allowed',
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
