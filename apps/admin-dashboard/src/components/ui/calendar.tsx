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
        caption_label: "text-xs font-bold text-[#333333]",
        dropdowns: "flex justify-center items-center gap-1.5",
        dropdown: "text-xs font-bold text-[#333333] bg-[#EAEFFF] hover:bg-white border border-[#E6E6E6] rounded-control px-2 py-1 cursor-pointer focus:outline-none focus:border-[#1E45FB]",
        months_dropdown: "text-xs font-bold text-[#333333] bg-[#EAEFFF] hover:bg-white border border-[#E6E6E6] rounded-control px-2 py-1 cursor-pointer focus:outline-none focus:border-[#1E45FB]",
        years_dropdown: "text-xs font-bold text-[#333333] bg-[#EAEFFF] hover:bg-white border border-[#E6E6E6] rounded-control px-2 py-1 cursor-pointer focus:outline-none focus:border-[#1E45FB]",
        nav: "space-x-1 flex items-center",
        button_previous: "h-7 w-7 bg-transparent p-0 opacity-70 hover:opacity-100 rounded-icon hover:bg-[#EAEFFF] text-[#333333] flex items-center justify-center transition cursor-pointer absolute left-1",
        button_next: "h-7 w-7 bg-transparent p-0 opacity-70 hover:opacity-100 rounded-icon hover:bg-[#EAEFFF] text-[#333333] flex items-center justify-center transition cursor-pointer absolute right-1",
        month_grid: "w-full border-collapse space-y-1",
        weekdays: "flex",
        weekday: "text-[#555555] rounded-icon w-8 font-normal text-[12.5px] text-center",
        week: "flex w-full mt-1.5",
        weeks: "space-y-1",
        day: "relative p-0 text-center text-xs focus-within:relative focus-within:z-20",
        day_button: "h-8 w-8 p-0 font-normal rounded-icon transition text-[#333333] text-xs flex items-center justify-center cursor-pointer hover:bg-[#EAEFFF]",
        today: "[&>button]:font-bold [&>button]:ring-1 [&>button]:ring-inset [&>button]:ring-[#1E45FB]",
        selected: "[&:not(.range-mid)>button]:!bg-[#1E45FB] [&:not(.range-mid)>button]:!text-white [&:not(.range-mid)>button]:font-bold",
        range_start: "bg-[#EAEFFF] rounded-r-icon [&>button]:!bg-[#1E45FB] [&>button]:!text-white",
        range_end: "bg-[#EAEFFF] rounded-l-icon [&>button]:!bg-[#1E45FB] [&>button]:!text-white",
        range_middle: "range-mid bg-[#EAEFFF] [&>button]:!bg-transparent [&>button]:!text-[#1534C8] [&>button]:font-normal [&>button]:hover:!bg-[#D1EEDC]",
        outside: "text-[#737373] opacity-40",
        disabled: "text-[#737373] opacity-50 cursor-not-allowed",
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
