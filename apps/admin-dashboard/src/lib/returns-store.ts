import { createCollection } from '@/lib/collection';
import { fetchRecordsPage, putRecords, type RecordsPageAnswer } from '@/lib/api/records';
import { createSignal } from '@/lib/signal';
import { api } from '@/lib/api/client';

/** Refused delivery, return of pieces, or exchange. */
export type ReturnType = 'refusal' | 'return' | 'exchange';

export const RETURN_TYPES: { id: ReturnType; label: string; hint: string }[] = [
  { id: 'refusal', label: 'رفض الاستلام', hint: 'المندوب وصل للعميل، والعميل رفض الطلب. يرجع الطلب كله.' },
  { id: 'return', label: 'مرتجع', hint: 'العميل استلم الطلب، ثم أرجع قطعة أو أكثر أو الطلب كله.' },
  { id: 'exchange', label: 'استبدال', hint: 'العميل يرجّع قطعة ويأخذ بدلها قطعة أخرى، والشحن ذهابًا وإيابًا.' },
];

/** Where the returned goods are. */
export type ReturnStatus = 'awaiting' | 'in_transit' | 'received' | 'closed';

export const RETURN_STATUSES: { id: ReturnStatus; label: string; color: string; solid: string }[] = [
  { id: 'awaiting', label: 'القطع ما زالت عند العميل', color: 'text-[#000000]', solid: 'bg-[#1DB954]' },
  { id: 'in_transit', label: 'القطع في الطريق إلى المخزن', color: 'text-[#000000]', solid: 'bg-[#1ED760]' },
  { id: 'received', label: 'القطع وصلت وفُحصت', color: 'text-[#000000]', solid: 'bg-[#1ED760]' },
  { id: 'closed', label: 'الحالة انتهت', color: 'text-[#000000]', solid: 'bg-[#1DB954]' },
];

/** Where the customer's money stands for this case. */
export type MoneyStatus = 'none' | 'refund_pending' | 'refunded' | 'collect_pending' | 'collected' | 'carried_forward' | 'waived';

export const MONEY_STATUSES: { id: MoneyStatus; label: string; color: string; solid: string }[] = [
  { id: 'none', label: 'لا توجد مبالغ مستحقة', color: 'text-[#000000]', solid: 'bg-[#1ED760]' },
  { id: 'refund_pending', label: 'مبلغ مستحق للعميل', color: 'text-[#000000]', solid: 'bg-[#1DB954]' },
  { id: 'refunded', label: 'تم رد المبلغ للعميل', color: 'text-[#000000]', solid: 'bg-[#1DB954]' },
  { id: 'collect_pending', label: 'مبلغ مستحق على العميل', color: 'text-[#000000]', solid: 'bg-[#000000]' },
  { id: 'collected', label: 'تم التحصيل من العميل', color: 'text-[#000000]', solid: 'bg-[#1ED760]' },
  { id: 'carried_forward', label: 'تُضاف على طلبه القادم', color: 'text-[#000000]', solid: 'bg-[#1ED760]' },
  { id: 'waived', label: 'تم التنازل عن المبلغ', color: 'text-[#000000]', solid: 'bg-[#1ED760]' },
];

/** good: back to the stock; damaged: in shipping or by the store; customer_damaged: the customer damaged it (a surcharge may apply). */
export type ItemCondition = 'good' | 'damaged' | 'customer_damaged';

export const CONDITION_LABELS: Record<ItemCondition, string> = {
  good: 'سليمة',
  damaged: 'تالفة من الشحن',
  customer_damaged: 'أتلفها العميل',
};

/** Damaged pieces go to the damaged goods page, whoever damaged them. */
export const isDamaged = (c: ItemCondition) => c !== 'good';

/** Who pays a shipping cost in a refusal, return or exchange. */
export type ShippingPayer = 'store' | 'customer' | 'half' | 'fixed';

export const SHIPPING_PAYERS: { id: ShippingPayer; label: string }[] = [
  { id: 'store', label: 'المتجر' },
  { id: 'customer', label: 'العميل' },
  { id: 'half', label: 'مناصفة' },
  { id: 'fixed', label: 'مبلغ محدد' },
];

/** The payer choice that matches a suggested share, so the window opens on the shipping policy. */
export const payerOf = (share: number, cost: number): ShippingPayer => (share <= 0 ? 'store' : share === cost ? 'customer' : share === Math.round(cost / 2) ? 'half' : 'fixed');

export interface ReturnItem {
  name: string;
  variant?: string;
  quantity: number;
  unitPrice: number;
  condition: ItemCondition;
}

export interface ReturnCase {
  id: string;
  type: ReturnType;
  orderId?: string;
  orderNumber: string;
  /** The case number in the unified numbering (RT-1001), given by the API. */
  number?: string;
  customerName: string;
  customerPhone: string;
  governorate: string;
  items: ReturnItem[];
  /** Store fault (wrong or defective item) makes returns and exchanges free for the customer. */
  faultBy: 'customer' | 'store';
  reason?: string;
  /** What the return trip costs the store with the shipping company (EGP). */
  shippingCost: number;
  /** The part of the shipping cost the customer pays (EGP). */
  customerShare: number;
  /** Money already paid by the customer for the returned pieces (EGP). */
  paidByCustomer: number;
  status: ReturnStatus;
  moneyStatus: MoneyStatus;
  /** ISO date. */
  date: string;
  notes?: string;
  /** Extra amount on the customer for pieces they damaged (EGP). */
  surcharge?: number;
  /** Tracking number of the return or exchange shipment with the carrier. */
  returnTracking?: string;
  /** carried_forward: the order the amount was added to, once the customer ordered again. */
  carriedToOrder?: string;
  /** True once the pieces arrived and were checked: good ones went back to the stock, damaged ones to damaged goods. */
  received?: boolean;
  /** Replacement order created when an exchange is registered. */
  exchangeOrderId?: string;
  exchangeOrderNumber?: string;
  /** Why the case waits for the merchant (sent by the server with the list). */
  attentionReason?: string;
}

export const itemsValue = (items: ReturnItem[]) => items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);

/**
 * Net money between the store and the customer: positive means the store owes the
 * customer (refund), negative means the customer owes the store (collect).
 */
export const customerBalance = (c: Pick<ReturnCase, 'paidByCustomer' | 'customerShare' | 'surcharge'>) => c.paidByCustomer - c.customerShare - (c.surcharge ?? 0);

/**
 * The return cases the dashboard has read: the returns page asks the server for its page
 * (`fetchReturnsPage`, plan PLAN_server_calculations phase 4), and the return window for the cases
 * of one order (`loadCasesOfOrder`). It is a cache of what screens show, never the whole list.
 */
export const returnsStore = createCollection<ReturnCase>([]);

/** Told when the server's cases may have changed, so an open returns list reads its page again. */
export const returnsChanged = createSignal();

/** Return cases on the API (`/admin/returns`). */
export const remoteReturns = { store: returnsStore, path: '/returns' };

/** Sums of the filtered cases, for the page's tiles. */
export interface ReturnsSummary {
  shipping: number;
  customerShare: number;
  owedToCustomers: number;
  owedByCustomers: number;
}

type ReturnsAnswer = RecordsPageAnswer<ReturnCase> & { summary: ReturnsSummary };

/** One page of the returns list (tab counters and the sums of the filtered cases). */
export type ReturnsPage = ReturnsAnswer & { ids: string[]; tabCounts: Record<string, number> };

const pageCache = new Map<string, ReturnsPage>();

/** Reads one page of the returns list (`query` from `returnsListQuery`) into the cache. */
export async function fetchReturnsPage(query: string): Promise<ReturnsPage> {
  const page = await fetchRecordsPage<ReturnCase, ReturnsAnswer>(remoteReturns, query);
  pageCache.set(query, page);
  return page;
}

/** The last answer for a list query, so the list opens full instead of empty. */
export const cachedReturnsPage = (query: string) => pageCache.get(query) ?? null;

/** Reads every case of one order into the cache (the pieces it already returned). */
export async function loadCasesOfOrder(orderId: string) {
  const res = await api<{ data: ReturnCase[] }>('GET', `/admin/returns?orderId=${encodeURIComponent(orderId)}`);
  putRecords(returnsStore, res.data ?? []);
}
