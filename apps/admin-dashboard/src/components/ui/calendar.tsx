import * as React from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { DayPicker } from "react-day-picker"
import { cn } from "cn"

export type CalendarProps = React.ComponentProps<typeof DayPicker>

function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  ...props
}: CalendarProps) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn("p-3 bg-white", className)}
      classNames={{
        months: "flex flex-col sm:flex-row gap-4",
        month: "space-y-3",
        month_caption: "flex justify-center pt-1 pb-1 relative items-center",
        caption_label: "text-xs font-bold text-[#1E2022]",
        dropdowns: "flex justify-center items-center gap-1.5",
        dropdown: "text-xs font-bold text-[#1E2022] bg-[#F1F5F9] hover:bg-white border border-[#E2E5EB] rounded-control px-2 py-1 cursor-pointer focus:outline-none focus:border-[#E60000]",
        months_dropdown: "text-xs font-bold text-[#1E2022] bg-[#F1F5F9] hover:bg-white border border-[#E2E5EB] rounded-control px-2 py-1 cursor-pointer focus:outline-none focus:border-[#E60000]",
        years_dropdown: "text-xs font-bold text-[#1E2022] bg-[#F1F5F9] hover:bg-white border border-[#E2E5EB] rounded-control px-2 py-1 cursor-pointer focus:outline-none focus:border-[#E60000]",
        nav: "space-x-1 flex items-center",
        button_previous: "h-7 w-7 bg-transparent p-0 opacity-70 hover:opacity-100 rounded-icon hover:bg-[#F1F5F9] text-[#1E2022] flex items-center justify-center transition cursor-pointer absolute left-1",
        button_next: "h-7 w-7 bg-transparent p-0 opacity-70 hover:opacity-100 rounded-icon hover:bg-[#F1F5F9] text-[#1E2022] flex items-center justify-center transition cursor-pointer absolute right-1",
        month_grid: "w-full border-collapse space-y-1",
        weekdays: "flex",
        weekday: "text-[#64748B] rounded-icon w-8 font-normal text-[11px] text-center",
        week: "flex w-full mt-1.5",
        weeks: "space-y-1",
        day: "relative p-0 text-center text-xs focus-within:relative focus-within:z-20",
        day_button: "h-8 w-8 p-0 font-normal rounded-icon transition text-[#1E2022] text-xs flex items-center justify-center cursor-pointer hover:bg-[#F1F5F9]",
        today: "[&>button]:font-bold [&>button]:ring-1 [&>button]:ring-inset [&>button]:ring-[#E60000]",
        selected: "[&:not(.range-mid)>button]:!bg-[#E60000] [&:not(.range-mid)>button]:!text-white [&:not(.range-mid)>button]:font-bold",
        range_start: "bg-[#FFF0F0] rounded-r-icon [&>button]:!bg-[#E60000] [&>button]:!text-white",
        range_end: "bg-[#FFF0F0] rounded-l-icon [&>button]:!bg-[#E60000] [&>button]:!text-white",
        range_middle: "range-mid bg-[#FFF0F0] [&>button]:!bg-transparent [&>button]:!text-[#BD0000] [&>button]:font-normal [&>button]:hover:!bg-[#D1EEDC]",
        outside: "text-[#94A3B8] opacity-40",
        disabled: "text-[#94A3B8] opacity-50 cursor-not-allowed",
        hidden: "invisible",
        ...classNames,
      }}
      components={{
        Chevron: ({ orientation }) => {
          if (orientation === "left") {
            return <ChevronLeft className="h-4 w-4" />
          }
          return <ChevronRight className="h-4 w-4" />
        },
      }}
      {...props}
    />
  )
}
Calendar.displayName = "Calendar"

export { Calendar }
