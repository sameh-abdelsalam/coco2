import { createCollection } from '@/lib/collection';
import { api } from '@/lib/api/client';
import { fetchRecordsPage, type RecordsPageAnswer } from '@/lib/api/records';
import { createSignal } from '@/lib/signal';
import type { OrderItem } from '@/types';

/** Where a cart is now: still abandoned, recovered on its own, or recovered after a WhatsApp message. */
export type CartStatus = 'abandoned' | 'recovered_self' | 'recovered_whatsapp';

export const CART_STATUSES: { id: CartStatus; label: string; color: string; solid: string }[] = [
  { id: 'abandoned', label: 'ما زالت متروكة', color: 'text-[#252943]', solid: 'bg-[#3A4EFB]' },
  { id: 'recovered_whatsapp', label: 'عادت بعد رسالة واتساب', color: 'text-[#252943]', solid: 'bg-[#3A4EFB]' },
  { id: 'recovered_self', label: 'عادت تلقائيًا', color: 'text-[#252943]', solid: 'bg-[#33A4FA]' },
];

export interface AbandonedCart {
  id: string;
  /** Its number in the unified numbering (CU-1001, PR-1001, ...), given by the API. */
  number?: string;
  customerName: string;
  phone: string;
  items: OrderItem[];
  /** Campaign or channel the visitor came from, when known. */
  source?: string;
  /** ISO date-time of the last activity on the cart. */
  lastActivity: string;
  status: CartStatus;
  /** Order number created when the cart was recovered. */
  orderNumber?: string;
  /** How far the customer got in the checkout. */
  step?: CartStep;
  /** Follow-up score 0-100 (delivery rate, value, step): higher first. */
  score?: number;
  governorate?: string;
  /** Campaign details of the visit (utm fields, click ids). */
  attribution?: { campaign?: string; source?: string; content?: string };
  /** Recovery messages sent to this cart. */
  messagesSent?: number;
  /** Amount of the order the cart became (pounds). */
  recoveredTotal?: number;
  couponCode?: string;
}

export type CartStep = 'cart' | 'details' | 'shipping' | 'payment';

/** Checkout steps in the merchant's words. */
export const CART_STEPS: Record<CartStep, string> = {
  cart: 'في السلة',
  details: 'بيانات العميل',
  shipping: 'الشحن',
  payment: 'الدفع',
};

export const cartValue = (c: AbandonedCart) => c.items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);

/** Abandoned carts, loaded from the API after sign-in. */
export const abandonedCartsStore = createCollection<AbandonedCart>([]);

export interface RecoveryMessage {
  /** Each message can be turned on or off. */
  enabled: boolean;
  /** Minutes after the last activity. */
  delayMinutes: number;
  /** Empty means the default text is used. */
  text: string;
  /** Discount code sent with this message (empty = none). */
  couponId?: string;
}

/** Everything the merchant controls about abandoned carts (same shape as the API's RecoverySettings). */
export interface RecoverySettings {
  id: 'default';
  /** WhatsApp messages on or off (carts are registered either way). */
  enabled: boolean;
  /** Minutes a cart with a phone stays idle before it counts as abandoned. */
  abandonAfterMinutes: number;
  /** Up to three messages, each after the previous one. */
  messages: RecoveryMessage[];
  /** No messages between these hours (store time); they go when the quiet hours end. */
  quietHours: { enabled: boolean; from: number; to: number };
  /** Skip customers whose delivery rate is under minDeliveryRate (%). */
  skipLowRate: boolean;
  minDeliveryRate: number;
  /** Add "only N left" when a product in the cart is really running out. */
  lowStockLine: boolean;
  /** At most this many recovery messages to one phone in 7 days (0 = no limit). */
  weeklyLimit: number;
}

export const DEFAULT_RECOVERY: RecoverySettings = {
  id: 'default',
  enabled: false,
  abandonAfterMinutes: 15,
  messages: [
    { enabled: true, delayMinutes: 30, text: '' },
    { enabled: true, delayMinutes: 1440, text: '' },
    { enabled: false, delayMinutes: 2880, text: '' },
  ],
  quietHours: { enabled: true, from: 23, to: 9 },
  skipLowRate: false,
  minDeliveryRate: 50,
  lowStockLine: true,
  weeklyLimit: 3,
};

/** Abandoned carts settings (one record). */
export const recoverySettingsStore = createCollection<RecoverySettings>([DEFAULT_RECOVERY]);

/** Abandoned carts on the API (`/admin/carts`); the store front writes them. */
export const remoteCarts = { store: abandonedCartsStore, path: '/carts' };

/** Told when the server's carts may have changed, so an open carts list reads its page again. */
export const cartsChanged = createSignal();

/** Reads one page of carts (`query` from `cartListQuery`) into the cache. */
export const fetchCartsPage = (query: string) => fetchRecordsPage<AbandonedCart, RecordsPageAnswer<AbandonedCart>>(remoteCarts, query);
export type CartsPage = Awaited<ReturnType<typeof fetchCartsPage>>;

/** One row of a report breakdown: a name, how many carts, how many came back, their value. */
export interface CartCount {
  key: string;
  carts: number;
  recovered: number;
  value: number;
}

/** The abandoned carts report of a period, counted by the server (GET /admin/carts/stats). */
export interface CartStats {
  abandoned: number;
  recoveredWhatsapp: number;
  recoveredSelf: number;
  recoveryRate: number;
  abandonedValue: number;
  recoveredByMessages: number;
  stillAbandonedValue: number;
  recoveredWhatsappValue: number;
  recoveredSelfValue: number;
  stopAtShipping: number;
  bySteps: CartCount[];
  byProducts: CartCount[];
  bySources: CartCount[];
  byCampaigns: CartCount[];
  byGovernorates: CartCount[];
}

/** Reads the report for carts registered between two dates (YYYY-MM-DD, inclusive). */
export const fetchCartStats = (from: string, to: string) => api<{ data: CartStats }>('GET', `/admin/carts/stats?from=${from}&to=${to}`).then((r) => r.data);
