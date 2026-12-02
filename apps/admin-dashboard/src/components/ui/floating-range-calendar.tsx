import * as React from "react"
import { format } from "date-fns"
import { arSA } from "date-fns/locale"
import type { DateRange } from "react-day-picker"

import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

/** date-fns' short Arabic month names end in a tatweel ("ديسـ"); koko never shows one. */
const formatDay = (d: Date, pattern: string) => format(d, pattern, { locale: arSA }).replace(/ـ/g, "")

export function formatDateRange(r: DateRange | undefined, pattern = "d MMM") {
  if (!r?.from) return ""
  const from = formatDay(r.from, pattern)
  if (!r.to || r.to.getTime() === r.from.getTime()) return from
  return `${from} - ${formatDay(r.to, pattern)}`
}

export interface FloatingRangeCalendarProps {
  /** The trigger element (rendered with asChild). */
  children: React.ReactNode
  value?: DateRange
  onApply: (range: DateRange) => void
  title?: string
  align?: "start" | "center" | "end"
  allowFuture?: boolean
}

/**
 * The single floating date-range calendar used across the dashboard.
 * Project rule: every date picker must use this component (no inline calendars).
 */
export function FloatingRangeCalendar({
  children,
  value,
  onApply,
  title = "اختر بداية ونهاية الفترة",
  align = "start",
  allowFuture = false,
}: FloatingRangeCalendarProps) {
  const [open, setOpen] = React.useState(false)
  const [draft, setDraft] = React.useState<DateRange | undefined>(value)

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) setDraft(value)
      }}
    >
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        align={align}
        sideOffset={6}
        collisionPadding={12}
        className="w-auto p-0 rounded-container overflow-hidden"
      >
        <div className="px-3 py-2 border-b border-[#C8C8C8] bg-[#EAF7F0]">
          <span className="text-xs font-bold text-[#333333]">{title}</span>
        </div>
        <Calendar
          mode="range"
          numberOfMonths={2}
          locale={arSA}
          numerals="latn"
          dir="rtl"
          selected={draft}
          onSelect={setDraft}
          defaultMonth={draft?.from}
          disabled={allowFuture ? undefined : { after: new Date() }}
          className="p-3"
        />
        <div className="flex items-center justify-between gap-3 px-3 py-2 border-t border-[#C8C8C8]">
          <span className="text-[11px] text-[#555555]">
            {draft?.from ? formatDateRange(draft, "d MMM yyyy") : "لم يتم التحديد"}
          </span>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-3 py-1 text-xs font-bold rounded-control border border-[#A8A8A8] bg-white text-[#333333] hover:bg-[#EAF7F0] cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="button"
              disabled={!draft?.from}
              onClick={() => {
                if (!draft?.from) return
                onApply({ from: draft.from, to: draft.to ?? draft.from })
                setOpen(false)
              }}
              className="px-3 py-1 text-xs font-bold rounded-control bg-[#0F9D58] text-white border border-[#0F9D58] hover:bg-[#0B5E3B] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              تطبيق
            </button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
