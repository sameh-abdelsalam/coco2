import { useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/api/client';

/**
 * The store's figures counted on the server (GET /admin/reports/overview, owner 2026-11-29): the
 * home page and the reports read them instead of every order. Amounts are in pounds.
 */

export interface CarrierReport {
  carrier: string;
  label: string;
  shipments: number;
  onTheWay: number;
  delivered: number;
  refused: number;
  held: number;
}

export interface DayReport {
  date: string;
  orders: number;
  delivered: number;
  sales: number;
}

export interface ProductReport {
  name: string;
  quantity: number;
  sales: number;
}

export interface Overview {
  from: string;
  to: string;
  orders: number;
  new: number;
  confirmed: number;
  processing: number;
  shipped: number;
  delivered: number;
  refused: number;
  returned: number;
  cancelled: number;
  lost: number;
  deliveryRate: number | null;
  sales: number;
  received: number;
  heldByCarriers: number;
  toCollect: number;
  averageSale: number;
  whatsappSent: number;
  whatsappConfirmed: number;
  autoConfirmed: number;
  todayOrders: number;
  todayShipped: number;
  needsAction: number;
  carriers: CarrierReport[];
  days: DayReport[];
  products: ProductReport[];
}

/** YYYY-MM-DD of a date on the merchant's calendar. */
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The period as a query string; a request left for another period or a closed screen is aborted. */
const periodQuery = (from: string, to: string) => new URLSearchParams({ from, to }).toString();

/** The figures of a period (both days included); the answer for the last asked period is kept while the next loads. */
export function useOverview(from: string, to: string): { data: Overview | null; error: string; loading: boolean } {
  const [state, setState] = useState<{ data: Overview | null; error: string; loading: boolean }>({ data: null, error: '', loading: true });
  useEffect(() => {
    let alive = true;
    const ctrl = new AbortController();
    setState((s) => ({ ...s, loading: true }));
    api<{ data: Overview }>('GET', `/admin/reports/overview?${periodQuery(from, to)}`, undefined, { signal: ctrl.signal })
      .then((res) => alive && setState({ data: res.data, error: '', loading: false }))
      .catch((e) => alive && setState((s) => ({ ...s, error: errorMessage(e), loading: false })));
    return () => {
      alive = false;
      ctrl.abort();
    };
  }, [from, to]);
  return state;
}

export interface MoneyLine {
  kind: 'transfer' | 'cod_collected' | 'refund' | 'remittance' | 'compensation' | 'credit' | 'charge';
  channel: string;
  count: number;
  amount: number;
  fees: number;
}

export interface CarrierBalance {
  name: string;
  held: number;
  owed: number;
  balance: number;
}

export interface MoneyEntryRow {
  at: string;
  orderNumber: string;
  kind: MoneyLine['kind'];
  channel: string;
  amount: number;
  fee: number;
  reference: string;
  by: string;
}

export interface MoneyReport {
  from: string;
  to: string;
  lines: MoneyLine[];
  in: number;
  refunds: number;
  fees: number;
  net: number;
  remitted: number;
  carriers: CarrierBalance[];
  entries: MoneyEntryRow[];
}

/** The period's money from the ledger and the balances with carriers now (GET /admin/reports/money). */
export function useMoneyReport(from: string, to: string): { data: MoneyReport | null; error: string; loading: boolean } {
  const [state, setState] = useState<{ data: MoneyReport | null; error: string; loading: boolean }>({ data: null, error: '', loading: true });
  useEffect(() => {
    let alive = true;
    const ctrl = new AbortController();
    setState((s) => ({ ...s, loading: true }));
    api<{ data: MoneyReport }>('GET', `/admin/reports/money?${periodQuery(from, to)}`, undefined, { signal: ctrl.signal })
      .then((res) => alive && setState({ data: res.data, error: '', loading: false }))
      .catch((e) => alive && setState((s) => ({ ...s, error: errorMessage(e), loading: false })));
    return () => {
      alive = false;
      ctrl.abort();
    };
  }, [from, to]);
  return state;
}
