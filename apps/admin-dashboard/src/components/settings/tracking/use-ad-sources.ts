import { isoDay, todayISO } from '@/lib/order-dates';
import { useEffect, useState } from 'react';
import { loadSources, type SourceRow } from '@/lib/api/ads-api';
import { errorMessage } from '@/lib/api/client';
import { notify } from '@/lib/notify';

/** A date as the API reads it (YYYY-MM-DD). */
export const apiDay = isoDay;

/** The first day of the current month (the spend the merchant types is per month). */
export const monthStart = () => todayISO().slice(0, 8) + '01'; // the Cairo month, as the server counts it

/**
 * The orders by source for a period, counted on the server (`/admin/ads/sources`), so the ads
 * center never reads every order. `undefined` while the first answer is on its way, `null` when the
 * read failed (reported once), so a failure never reads as a period without orders.
 */
export function useAdSources(from = '', to = ''): SourceRow[] | null | undefined {
  const [rows, setRows] = useState<SourceRow[] | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    setRows(undefined);
    loadSources(from, to)
      .then((list) => alive && setRows(list))
      .catch((e) => {
        if (!alive) return;
        setRows(null);
        notify.error('تعذّر تحميل مصادر الطلبات', { description: errorMessage(e) });
      });
    return () => {
      alive = false;
    };
  }, [from, to]);
  return rows;
}
