import { api } from '@/lib/api/client';
import { useLastSeen, type SeenState } from '@/lib/last-seen';
import { useLiveTickEvery } from '@/lib/live-areas';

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

/**
 * The reports follow the areas that move their figures, read again at most every 10 seconds: they are
 * heavy, and a busy store changes orders many times a second.
 */
const useReportsTick = () => useLiveTickEvery(10_000, ['orders', 'returns', 'collections', 'transfers', 'damaged', 'products', 'ads']);

/** YYYY-MM-DD of a date on the merchant's calendar. */
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The period as a query string; a request left for another period or a closed screen is aborted. */
const periodQuery = (from: string, to: string) => new URLSearchParams({ from, to }).toString();

/** The figures of a period (both days included); the answer for the last asked period is kept while the next loads. */
export function useOverview(from: string, to: string): SeenState<Overview> {
  const q = periodQuery(from, to);
  // A period read before shows at once (owner, 2026-12-03: no loading on navigation) and is read again.
  return useLastSeen(
    `/admin/reports/overview?${q}`,
    (signal) => api<{ data: Overview }>('GET', `/admin/reports/overview?${q}`, undefined, { signal }).then((r) => r.data),
    useReportsTick(),
  );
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
  /** The period holds more movements than the cap: entries is the newest 5000 only. */
  entriesCapped?: boolean;
}

/** The period's money from the ledger and the balances with carriers now (GET /admin/reports/money). */
export function useMoneyReport(from: string, to: string): SeenState<MoneyReport> {
  const q = periodQuery(from, to);
  // A period read before shows at once (owner, 2026-12-03: no loading on navigation) and is read again.
  return useLastSeen(
    `/admin/reports/money?${q}`,
    (signal) => api<{ data: MoneyReport }>('GET', `/admin/reports/money?${q}`, undefined, { signal }).then((r) => r.data),
    useReportsTick(),
  );
}

/** One product's margin before shipping, fees and ads (pieces the customers kept). */
export interface ProductProfit {
  name: string;
  quantity: number;
  sales: number;
  cost: number;
  margin: number;
  missingCost: boolean;
}

/** One day of orders: what came in, what they cost (goods, shipping, return trips, fees), the difference. */
export interface DayProfit {
  date: string;
  orders: number;
  income: number;
  costs: number;
  net: number;
}

/** One ad campaign (empty platform and campaign: orders without a campaign). */
export interface CampaignProfit {
  platform: string;
  campaign: string;
  orders: number;
  income: number;
  costs: number;
  spend: number;
  net: number;
}

/** One shipping company or courier of the period. */
export interface CarrierProfit {
  label: string;
  shipments: number;
  refused: number;
  shipping: number;
  returnShipping: number;
  income: number;
}

/** Profit and loss of the orders created in a period (GET /admin/reports/profit, owner 2026-12-04). */
export interface Profit {
  from: string;
  to: string;
  received: number;
  returnCharges: number;
  income: number;
  goods: number;
  shipping: number;
  returnShipping: number;
  fees: number;
  damaged: number;
  ads: number;
  costs: number;
  net: number;
  linesWithoutCost: number;
  goodsEstimated: number;
  shipmentsWithoutCost: number;
  damagedPending: number;
  adsPartial: boolean;
  products: ProductProfit[];
  days: DayProfit[];
  campaigns: CampaignProfit[];
  carriers: CarrierProfit[];
}

/** The period's profit; the last answer shows at once while the next loads. */
export function useProfit(from: string, to: string): SeenState<Profit> {
  const q = periodQuery(from, to);
  return useLastSeen(
    `/admin/reports/profit?${q}`,
    (signal) => api<{ data: Profit }>('GET', `/admin/reports/profit?${q}`, undefined, { signal }).then((r) => r.data),
    useReportsTick(),
  );
}

export interface CountRow {
  name: string;
  count: number;
}

/** Every side of the store for a period (GET /admin/reports/insights, owner 2026-12-04). */
export interface Insights {
  from: string;
  to: string;
  payments: { plan: string; orders: number; delivered: number; refused: number; total: number; received: number }[];
  governorates: { name: string; orders: number; delivered: number; refused: number; returned: number; rate: number | null }[];
  returns: {
    cases: number;
    refusals: number;
    returns: number;
    exchanges: number;
    storeFault: number;
    customerFault: number;
    reasons: CountRow[];
    products: CountRow[];
    damaged: number;
  };
  customers: { buyers: number; new: number; returning: number; top: { name: string; phone: string; orders: number; received: number }[] };
  discounts: { code: string; orders: number; discount: number; sales: number }[];
  stock: { variants: number; pieces: number; costValue: number; priceValue: number; out: number; low: number; lowAt: number; withoutCost: number };
}

/** The period's insights; the last answer shows at once while the next loads. */
export function useInsights(from: string, to: string): SeenState<Insights> {
  const q = periodQuery(from, to);
  return useLastSeen(
    `/admin/reports/insights?${q}`,
    (signal) => api<{ data: Insights }>('GET', `/admin/reports/insights?${q}`, undefined, { signal }).then((r) => r.data),
    useReportsTick(),
  );
}
