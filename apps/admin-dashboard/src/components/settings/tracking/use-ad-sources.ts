import { isoDay, todayISO } from '@/lib/order-dates';
import { useEffect } from 'react';
import { useLastSeen, type SeenState } from '@/lib/last-seen';
import { loadSources, type SourceRow } from '@/lib/api/ads-api';
import { notify } from '@/lib/notify';
import { useLiveTickEvery } from '@/lib/live-areas';

/** A date as the API reads it (YYYY-MM-DD). */
export const apiDay = isoDay;

/** The first day of the current month (the spend the merchant types is per month). */
export const monthStart = () => todayISO().slice(0, 8) + '01'; // the Cairo month, as the server counts it

/**
 * The orders by source for a period, counted on the server (`/admin/ads/sources`), so the ads
 * center never reads every order. `undefined` while the first answer is on its way, `null` when the
 * read failed (reported once), so a failure never reads as a period without orders.
 */
export function useAdSources(from = '', to = ''): SeenState<SourceRow[]>['data'] | undefined {
  // The sources read before show at once and are read again (owner, 2026-12-03: no loading on navigation).
  const { data, error, loading } = useLastSeen(`ad-sources|${from}|${to}`, () => loadSources(from, to), useLiveTickEvery(10_000, ['orders', 'ads']));
  useEffect(() => {
    if (error) notify.error('تعذّر تحميل مصادر الطلبات', { description: error });
  }, [error]);
  if (data) return data;
  return error && !loading ? null : undefined;
}
