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
      className={cn("p-3 font-['flat-jooza'] bg-white", className)}
      classNames={{
        months: "flex flex-col sm:flex-row gap-4",
        month: "space-y-3",
        month_caption: "flex justify-center pt-1 pb-1 relative items-center",
        caption_label: "text-xs font-bold text-[#17212F]",
        dropdowns: "flex justify-center items-center gap-1.5",
        dropdown: "text-xs font-bold text-[#17212F] bg-[#F1F4F7] hover:bg-white border border-[#C5CED9] rounded-control px-2 py-1 cursor-pointer focus:outline-none focus:border-[#00A844] font-['flat-jooza']",
        months_dropdown: "text-xs font-bold text-[#17212F] bg-[#F1F4F7] hover:bg-white border border-[#C5CED9] rounded-control px-2 py-1 cursor-pointer focus:outline-none focus:border-[#00A844] font-['flat-jooza']",
        years_dropdown: "text-xs font-bold text-[#17212F] bg-[#F1F4F7] hover:bg-white border border-[#C5CED9] rounded-control px-2 py-1 cursor-pointer focus:outline-none focus:border-[#00A844] font-['flat-jooza']",
        nav: "space-x-1 flex items-center",
        button_previous: "h-7 w-7 bg-transparent p-0 opacity-70 hover:opacity-100 rounded-icon hover:bg-[#F1F4F7] text-[#17212F] flex items-center justify-center transition cursor-pointer absolute left-1",
        button_next: "h-7 w-7 bg-transparent p-0 opacity-70 hover:opacity-100 rounded-icon hover:bg-[#F1F4F7] text-[#17212F] flex items-center justify-center transition cursor-pointer absolute right-1",
        month_grid: "w-full border-collapse space-y-1",
        weekdays: "flex",
        weekday: "text-[#526174] rounded-icon w-8 font-normal text-[11px] text-center",
        week: "flex w-full mt-1.5",
        weeks: "space-y-1",
        day: "relative p-0 text-center text-xs focus-within:relative focus-within:z-20",
        day_button: "h-8 w-8 p-0 font-normal rounded-icon transition text-[#17212F] text-xs flex items-center justify-center cursor-pointer hover:bg-[#F1F4F7]",
        today: "[&>button]:font-bold [&>button]:ring-1 [&>button]:ring-inset [&>button]:ring-[#00A844]",
        selected: "[&:not(.range-mid)>button]:!bg-[#00A844] [&:not(.range-mid)>button]:!text-white [&:not(.range-mid)>button]:font-bold",
        range_start: "bg-[#E5F5EB] rounded-r-icon [&>button]:!bg-[#00A844] [&>button]:!text-white",
        range_end: "bg-[#E5F5EB] rounded-l-icon [&>button]:!bg-[#00A844] [&>button]:!text-white",
        range_middle: "range-mid bg-[#E5F5EB] [&>button]:!bg-transparent [&>button]:!text-[#007E33] [&>button]:font-normal [&>button]:hover:!bg-[#D1EEDC]",
        outside: "text-[#68778A] opacity-40",
        disabled: "text-[#68778A] opacity-50 cursor-not-allowed",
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
