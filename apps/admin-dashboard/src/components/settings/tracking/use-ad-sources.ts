import { isoDay } from '@/lib/order-dates';
import { useEffect, useState } from 'react';
import { loadSources, type SourceRow } from '@/lib/api/ads-api';

/** A date as the API reads it (YYYY-MM-DD). */
export const apiDay = isoDay;

/** The first day of the current month (the spend the merchant types is per month). */
export const monthStart = () => {
  const d = new Date();
  return apiDay(new Date(Date.UTC(d.getFullYear(), d.getMonth(), 1)));
};

/**
 * The orders by source for a period, counted on the server (`/admin/ads/sources`), so the ads
 * center never reads every order. `undefined` while the first answer is on its way.
 */
export function useAdSources(from = '', to = ''): SourceRow[] | undefined {
  const [rows, setRows] = useState<SourceRow[] | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    loadSources(from, to)
      .then((list) => alive && setRows(list))
      .catch(() => alive && setRows([]));
    return () => {
      alive = false;
    };
  }, [from, to]);
  return rows;
}
