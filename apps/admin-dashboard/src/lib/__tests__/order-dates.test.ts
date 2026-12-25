import { describe, expect, it } from 'vitest';
import { addDaysISO, cairoFormat, parseOrderDate, formatOrderDate, showOrderDate } from '@/lib/order-dates';

describe('Cairo day arithmetic', () => {
  it('moves a day by whole days across months and years', () => {
    expect(addDaysISO('2026-12-10', 0)).toBe('2026-12-10');
    expect(addDaysISO('2026-12-10', -6)).toBe('2026-12-04');
    expect(addDaysISO('2026-01-01', -1)).toBe('2025-12-31');
    expect(addDaysISO('2026-02-28', 1)).toBe('2026-03-01');
  });

  it('reads an order date back as the same Cairo wall clock', () => {
    const d = parseOrderDate('2026/12/10 14:05');
    expect(d).toBeDefined();
    expect(formatOrderDate(d!)).toBe('2026/12/10 14:05');
  });
});

describe('12-hour times (owner, 2026-12-13)', () => {
  it('shows an API order date in 12 hours, once', () => {
    expect(showOrderDate('2026/11/28 14:05')).toBe('28/11/2026 2:05 PM');
    expect(showOrderDate('2026/11/28 00:30')).toBe('28/11/2026 12:30 AM');
    expect(showOrderDate('2026/11/28 2:05 PM')).toBe('28/11/2026 2:05 PM');
    expect(showOrderDate('2026/11/28 24:05')).toBe('28/11/2026 24:05');
  });
  it('writes AM / PM on the Cairo clock, never ص / م', () => {
    const text = cairoFormat({ hour: 'numeric', minute: '2-digit' }).format(new Date('2026-12-13T12:30:00Z'));
    expect(text).toContain('2:30');
    expect(text).toContain('PM');
    expect(text).not.toMatch(/[صم]/);
  });
});
