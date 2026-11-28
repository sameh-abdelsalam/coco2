/**
 * The order date as the API writes it: "2026/11/28 14:05" in the store's time (Cairo).
 * One format everywhere, so the list can filter by period and sort by it.
 */

const pad = (n: number) => String(n).padStart(2, '0')

/** "YYYY/MM/DD HH:mm" of a moment, the same text the API stores on an order. */
export const formatOrderDate = (d: Date) =>
  `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`

/** Reads an order date back; undefined when the text is not in that format. */
export function parseOrderDate(text: string): Date | undefined {
  const m = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(text.trim())
  if (!m) return undefined
  const [, y, mo, d, h = '0', mi = '0'] = m
  return new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi))
}
