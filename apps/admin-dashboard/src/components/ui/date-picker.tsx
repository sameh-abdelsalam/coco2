import * as React from "react"
import { format, subDays, startOfMonth, endOfMonth } from "date-fns"
import { arSA } from "date-fns/locale"
import { Calendar as CalendarIcon, ChevronDown } from "lucide-react"
import type { DateRange } from "react-day-picker"

import { cn } from "cn"
import { Calendar } from "@/components/ui/calendar"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"

export interface DateRangePickerProps {
  className?: string
  date?: DateRange | undefined
  onDateChange?: (date: DateRange | undefined) => void
  preset?: string
  onPresetChange?: (preset: string) => void
}

export function DateRangePicker({
  className,
  date,
  onDateChange,
  preset = "today",
  onPresetChange,
}: DateRangePickerProps) {
  const [internalDate, setInternalDate] = React.useState<DateRange | undefined>(date || {
    from: new Date(),
    to: new Date(),
  })
  const [isOpen, setIsOpen] = React.useState(false)

  const activeRange = date !== undefined ? date : internalDate

  const handleSelect = (range: DateRange | undefined) => {
    setInternalDate(range)
    onDateChange?.(range)
    if (range?.from && range?.to) {
      onPresetChange?.("custom")
    }
  }

  const handlePreset = (presetKey: string) => {
    onPresetChange?.(presetKey)
    const today = new Date()

    let newRange: DateRange = { from: today, to: today }
    if (presetKey === "today") {
      newRange = { from: today, to: today }
    } else if (presetKey === "yesterday") {
      const yesterday = subDays(today, 1)
      newRange = { from: yesterday, to: yesterday }
    } else if (presetKey === "last_7_days") {
      newRange = { from: subDays(today, 6), to: today }
    } else if (presetKey === "this_month") {
      newRange = { from: startOfMonth(today), to: endOfMonth(today) }
    } else if (presetKey === "last_30_days") {
      newRange = { from: subDays(today, 29), to: today }
    }

    setInternalDate(newRange)
    onDateChange?.(newRange)
    if (presetKey !== "custom") {
      setIsOpen(false)
    }
  }

  // Display label logic
  const getDisplayText = () => {
    if (preset === "today") return "اليوم (24 نوفمبر)"
    if (preset === "yesterday") return "أمس"
    if (preset === "last_7_days") return "آخر 7 أيام"
    if (preset === "this_month") return "هذا الشهر"
    if (preset === "last_30_days") return "آخر 30 يوم"

    if (activeRange?.from) {
      if (activeRange.to) {
        return `${format(activeRange.from, "d MMM", { locale: arSA })} - ${format(activeRange.to, "d MMM", { locale: arSA })}`
      }
      return format(activeRange.from, "d MMMM yyyy", { locale: arSA })
    }

    return "اختر الفترة"
  }

  return (
    <div className={cn("grid gap-2", className)}>
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={cn(
              "w-full h-8 px-2.5 text-xs font-bold text-[#17212F] bg-transparent hover:bg-[#F1F4F7] rounded-control flex items-center justify-between gap-1.5 transition cursor-pointer select-none",
              !activeRange && "text-[#68778A]"
            )}
          >
            <div className="flex items-center gap-1.5 truncate">
              <CalendarIcon className="w-3.5 h-3.5 text-[#00A844] shrink-0" />
              <span className="truncate">{getDisplayText()}</span>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-[#68778A] shrink-0" />
          </button>
        </PopoverTrigger>

        <PopoverContent
          className="w-auto p-0 rounded-container border border-[#C5CED9] shadow-2xl bg-white"
          align="start"
        >
          {/* Presets Bar */}
          <div className="p-3 border-b border-[#C5CED9] bg-[#F1F4F7] flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handlePreset("today")}
              className={cn(
                "px-2.5 py-1 text-xs font-bold rounded-control transition cursor-pointer",
                preset === "today"
                  ? "bg-[#00A844] text-white"
                  : "bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9]"
              )}
            >
              اليوم
            </button>
            <button
              type="button"
              onClick={() => handlePreset("yesterday")}
              className={cn(
                "px-2.5 py-1 text-xs font-bold rounded-control transition cursor-pointer",
                preset === "yesterday"
                  ? "bg-[#00A844] text-white"
                  : "bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9]"
              )}
            >
              أمس
            </button>
            <button
              type="button"
              onClick={() => handlePreset("last_7_days")}
              className={cn(
                "px-2.5 py-1 text-xs font-bold rounded-control transition cursor-pointer",
                preset === "last_7_days"
                  ? "bg-[#00A844] text-white"
                  : "bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9]"
              )}
            >
              آخر 7 أيام
            </button>
            <button
              type="button"
              onClick={() => handlePreset("this_month")}
              className={cn(
                "px-2.5 py-1 text-xs font-bold rounded-control transition cursor-pointer",
                preset === "this_month"
                  ? "bg-[#00A844] text-white"
                  : "bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9]"
              )}
            >
              هذا الشهر
            </button>
            <button
              type="button"
              onClick={() => handlePreset("last_30_days")}
              className={cn(
                "px-2.5 py-1 text-xs font-bold rounded-control transition cursor-pointer",
                preset === "last_30_days"
                  ? "bg-[#00A844] text-white"
                  : "bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9]"
              )}
            >
              آخر 30 يوم
            </button>
          </div>

          {/* Calendar Picker View */}
          <div className="p-2">
            <Calendar
              mode="range"
              defaultMonth={activeRange?.from || new Date()}
              selected={activeRange}
              onSelect={handleSelect}
              numberOfMonths={1}
            />
          </div>

          {/* Footer Range Confirmation */}
          <div className="p-3 border-t border-[#C5CED9] bg-[#F1F4F7] flex items-center justify-between text-xs">
            <span className="text-[#526174] font-medium">
              {activeRange?.from
                ? activeRange.to
                  ? `${format(activeRange.from, "yyyy/MM/dd")} إلى ${format(activeRange.to, "yyyy/MM/dd")}`
                  : `من: ${format(activeRange.from, "yyyy/MM/dd")}`
                : "حدد تاريخ البداية والنهاية"}
            </span>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="px-3 py-1 bg-[#00A844] hover:bg-[#008F3A] text-white font-bold rounded-control transition cursor-pointer"
            >
              تطبيق
            </button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}
