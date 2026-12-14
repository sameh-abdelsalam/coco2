import { describe, expect, it } from 'vitest';
import { cairoFormat, formatCairoTime } from '../order-dates';

// 2026-12-10 21:53 UTC is 11:53 PM in Cairo.
const at = new Date('2026-12-10T21:53:00Z');
const digits = (s: string) => s.replace(/[^\d/:APM ]/g, '');

describe('dates are digits, never a month name (owner, 2026-12-14)', () => {
  it('turns a month name into digits', () => {
    const s = cairoFormat({ day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }).format(at);
    expect(s).not.toMatch(/ديسمبر/);
    expect(digits(s)).toContain('10/12');
    expect(s).toContain('11:53 PM');
  });
  it('turns dateStyle into dd/mm/yyyy', () => {
    const s = formatCairoTime(at.toISOString(), { dateStyle: 'medium', timeStyle: 'short' });
    expect(digits(s)).toContain('10/12/2026');
    expect(s).toContain('PM');
  });
});
