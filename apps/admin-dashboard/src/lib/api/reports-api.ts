import { api } from '@/lib/api/client';
import { useLastSeen, type SeenState } from '@/lib/last-seen';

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
export function useOverview(from: string, to: string): SeenState<Overview> {
  const q = periodQuery(from, to);
  // A period read before shows at once (owner, 2026-12-03: no loading on navigation) and is read again.
  return useLastSeen(`/admin/reports/overview?${q}`, (signal) => api<{ data: Overview }>('GET', `/admin/reports/overview?${q}`, undefined, { signal }).then((r) => r.data));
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
export function useMoneyReport(from: string, to: string): SeenState<MoneyReport> {
  const q = periodQuery(from, to);
  // A period read before shows at once (owner, 2026-12-03: no loading on navigation) and is read again.
  return useLastSeen(`/admin/reports/money?${q}`, (signal) => api<{ data: MoneyReport }>('GET', `/admin/reports/money?${q}`, undefined, { signal }).then((r) => r.data));
}
