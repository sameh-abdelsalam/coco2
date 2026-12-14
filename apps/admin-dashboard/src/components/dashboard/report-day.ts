const dayFmt = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'short', day: '2-digit', month: '2-digit' });

/** A report's day (YYYY-MM-DD) as weekday, day and month; noon keeps it on the same day in every zone. */
export const reportDay = (date: string) => dayFmt.format(new Date(date + 'T12:00:00'));

/** The period of the same length that ends the day before `from` (the comparison of every figure). */
export function previousRange(from: string, to: string): { from: string; to: string } {
  const day = (v: string) => Date.UTC(+v.slice(0, 4), +v.slice(5, 7) - 1, +v.slice(8, 10));
  const len = Math.round((day(to) - day(from)) / 86400000) + 1;
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return { from: iso(day(from) - len * 86400000), to: iso(day(from) - 86400000) };
}
