import { showOrderDate } from '@/lib/order-dates';

/** Splits a shown date at its time: "10/12/2026 11:59 PM" or "10/12/2026، 11:59 PM". */
export function splitDateTime(text: string): [string, string] {
  const m = /^(.*?)[\s،,]*(?:في\s*)?(\d{1,2}:\d{2}(?::\d{2})?\s?(?:AM|PM)?)(.*)$/.exec(showOrderDate(text));
  return m && m[1] ? [m[1].trim(), (m[2] + m[3]).trim()] : [showOrderDate(text), ''];
}

/** A date with a time on two lines, the date then the time (owner, 2026-12-13: every date in the dashboard). */
export function DateLines({ text, className }: { text: string; className?: string }) {
  const [day, time] = splitDateTime(text);
  return (
    <span className={`inline-flex flex-col items-center max-md:flex-row max-md:gap-1.5 leading-tight ${className ?? ''}`}>
      <span>{day}</span>
      {time && <span dir="ltr">{time}</span>}
    </span>
  );
}
