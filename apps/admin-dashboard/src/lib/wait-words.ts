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

/** A wait in words after «بعد»: «6 ساعات», «يومين، الساعة 4 PM». */
export function waitWords(value: number, base: 'minute' | 'hour', at?: number) {
  const minutes = Math.round(value * WAIT_UNITS[base]);
  const unit = unitOf(minutes, ['minute', 'hour', 'day']);
  const words = countWords(minutes / WAIT_UNITS[unit], unit, true);
  return unit === 'day' && at !== undefined ? `${words}، الساعة ${hourLabel(at)}` : words;
}
