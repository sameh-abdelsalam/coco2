/**
 * The order date as the API writes it: "2026/11/28 14:05" in the store's time (Cairo).
 * One format everywhere, so the list can filter by period and sort by it.
 */

const pad = (n: number) => String(n).padStart(2, '0');

const CAIRO_PARTS = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Africa/Cairo',
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
});

/** The Cairo wall clock of a moment, whatever time zone the device is set to. */
const cairoClock = (d: Date) => {
  const parts = CAIRO_PARTS.formatToParts(d);
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value);
  return { y: part('year'), mo: part('month'), d: part('day'), h: part('hour') % 24, mi: part('minute') };
};

/** "YYYY/MM/DD HH:mm" of a moment in Cairo, the same text the API stores on an order. */
export const formatOrderDate = (d: Date) => {
  const c = cairoClock(d);
  return `${c.y}/${pad(c.mo)}/${pad(c.d)} ${pad(c.h)}:${pad(c.mi)}`;
};

/** Reads an order date (Cairo time) back as the real moment; undefined when the text is not in that format. */
export function parseOrderDate(text: string): Date | undefined {
  const m = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(text.trim());
  if (!m) return undefined;
  const [, y, mo, d, h = '0', mi = '0'] = m;
  // A day or time that does not exist is not a date: Date.UTC would roll it into the next month.
  const wall = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi));
  const back = new Date(wall);
  if (back.getUTCFullYear() !== Number(y) || back.getUTCMonth() !== Number(mo) - 1 || back.getUTCDate() !== Number(d) || Number(h) > 23 || Number(mi) > 59) return undefined;
  // Cairo's offset at that moment (summer time included): the wall clock read as UTC minus the moment.
  const offsetAt = (t: number) => {
    const c = cairoClock(new Date(t));
    return Date.UTC(c.y, c.mo - 1, c.d, c.h, c.mi) - t;
  };
  const guess = wall - offsetAt(wall);
  return new Date(wall - offsetAt(guess));
}

/**
 * A server moment (ISO) as Arabic date and time on the Cairo clock, never the device's time zone;
 * the text itself when it is not a date.
 */
export function formatCairoTime(iso: string, options: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' }): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : cairoFormat(options).format(d);
}

/** A date is digits, never a month name (owner, 2026-12-14): dateStyle and month names become dd/mm/yyyy. */
function numericDate({ dateStyle, timeStyle, ...o }: Intl.DateTimeFormatOptions): Intl.DateTimeFormatOptions {
  if (dateStyle) Object.assign(o, { day: '2-digit', month: '2-digit', year: 'numeric' });
  if (timeStyle) Object.assign(o, { hour: 'numeric', minute: '2-digit' });
  if (o.month && o.month !== 'numeric') o.month = '2-digit';
  if (o.month) o.day = o.day && '2-digit';
  return o;
}

/**
 * Arabic date and time on the Cairo clock, the time in 12 hours with AM / PM (owner, 2026-12-13), never ص / م.
 * Every date with a time in the dashboard goes through this.
 */
export function cairoFormat(options: Intl.DateTimeFormatOptions) {
  const fmt = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { ...numericDate(options), timeZone: 'Africa/Cairo', hour12: true });
  const hour = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', hourCycle: 'h23', hour: 'numeric' });
  return {
    format: (d: Date) =>
      fmt
        .formatToParts(d)
        .map((p) => (p.type === 'dayPeriod' ? (Number(hour.format(d)) < 12 ? 'AM' : 'PM') : p.value))
        .join(''),
  };
}

/** Today's date in Cairo as yyyy-mm-dd: the day the merchant sees, never the UTC day (audit A83). */
export const todayISO = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });

/**
 * A calendar day picked on the device as yyyy-mm-dd. toISOString() turns the device's midnight into
 * UTC, which in Cairo is the day before: picking 5 November sent 4 November.
 */
export const isoDay = (d: Date) => d.toLocaleDateString('en-CA');

/** A yyyy-mm-dd day moved by whole days, with no time zone involved. */
export const addDaysISO = (iso: string, days: number) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

/** An order date as the API writes it ("2026/11/28 14:05") shown day first, in 12 hours: "28/11/2026 2:05 PM". */
export const showOrderDate = (text = '') => {
  const day = text.replace(/\b(\d{4})\/(\d{2})\/(\d{2})\b/, '$3/$2/$1');
  return /\b(AM|PM)\b/.test(day)
    ? day
    : day.replace(/(\d{1,2}):(\d{2})(?!\d)/, (whole, h: string, m: string) =>
        Number(h) > 23 || Number(m) > 59 ? whole : `${Number(h) % 12 || 12}:${m} ${Number(h) < 12 ? 'AM' : 'PM'}`,
      );
};
