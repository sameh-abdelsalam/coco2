import { describe, expect, it } from 'vitest';
import { previousRange } from '@/components/dashboard/report-day';

describe('previousRange', () => {
  it('is the same number of days, ending the day before', () => {
    expect(previousRange('2026-12-01', '2026-12-30')).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(previousRange('2026-03-01', '2026-03-01')).toEqual({ from: '2026-02-28', to: '2026-02-28' });
    expect(previousRange('2026-01-01', '2026-01-07')).toEqual({ from: '2025-12-25', to: '2025-12-31' });
  });
});
