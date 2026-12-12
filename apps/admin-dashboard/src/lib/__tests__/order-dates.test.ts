import { describe, expect, it } from 'vitest';
import { addDaysISO, parseOrderDate, formatOrderDate } from '@/lib/order-dates';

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
