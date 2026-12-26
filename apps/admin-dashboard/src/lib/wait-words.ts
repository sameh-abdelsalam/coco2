import { hourLabel } from '@/components/common/HourSelect';
import { countWords } from '@/lib/count-words';

/** The units a wait is written in, in minutes. */
export const WAIT_UNITS = { minute: 1, hour: 60, day: 1440 } as const;
export type WaitUnit = keyof typeof WAIT_UNITS;

/** The biggest of `units` that says `minutes` as a whole number: 2880 is 2 days, 90 is 90 minutes. */
export function unitOf(minutes: number, units: WaitUnit[]): WaitUnit {
  const whole = [...units].sort((a, b) => WAIT_UNITS[b] - WAIT_UNITS[a]).find((u) => minutes > 0 && Math.round(minutes) % WAIT_UNITS[u] === 0);
  return whole ?? units[0];
}

export interface Wait {
  hours: number;
  at?: number;
}

/** When a wait started at `from` ends, both in hours from a midnight (`waitEnds`, orders/waits.go). */
function endsAt(from: number, { hours, at }: Wait) {
  if (at === undefined || hours < 24 || hours % 24 !== 0) return from + hours;
  const end = Math.floor(from / 24) * 24 + hours + at;
  return end - from < 6 ? end + 24 : end;
}

/** At how many of the day's 24 starting hours the reminder number `nth` comes before every one of `ends` (`remindConfirmations`). */
export const remindedBefore = (reminder: Wait, nth: number, ends: Wait[]) =>
  Array.from({ length: 24 }, (_, h) => {
    let due = h;
    for (let i = 0; i < nth; i++) due = endsAt(due, reminder);
    return ends.every((e) => due < endsAt(h, e));
  }).filter(Boolean).length;

/** A wait in words after «بعد»: «6 ساعات», «يومين، الساعة 4 PM». */
export function waitWords(value: number, base: 'minute' | 'hour', at?: number) {
  const minutes = Math.round(value * WAIT_UNITS[base]);
  const unit = unitOf(minutes, ['minute', 'hour', 'day']);
  const words = countWords(minutes / WAIT_UNITS[unit], unit, true);
  return unit === 'day' && at !== undefined ? `${words}، الساعة ${hourLabel(at)}` : words;
}
