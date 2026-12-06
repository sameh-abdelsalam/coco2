import { api } from '@/lib/api/client';

/** The store's yearly subscription to CoCo Orders, paid through EasyKash (owner only). */
export interface Subscription {
  /** When the paid year ends; null before the first payment. */
  paidUntil: string | null;
  active: boolean;
  /** The yearly price in EGP. */
  price: number;
}

export const fetchSubscription = () => api<Subscription>('GET', '/admin/subscription');

/** The payment ways offered (owner 2026-12-07); the API maps each to its EasyKash option. */
export type PayMethod = 'card' | 'wallet' | 'fawry' | 'aman' | 'applepay';

/** Opens a payment on EasyKash for one way; the answer is the hosted page the owner goes to. */
export const startSubscriptionPayment = (mobile: string, method: PayMethod) => api<{ url: string }>('POST', '/admin/subscription/pay', { mobile, method });

/** One store in the platform list (platform admins only). */
export interface PlatformStore {
  id: string;
  name: string;
  slug: string;
  ownerEmail: string;
  createdAt: string;
  paidUntil: string | null;
  active: boolean;
  lastPaidAt: string | null;
  lastAmount: number | null;
  lastMethod: string;
  lastRef: string;
}

export interface PlatformStoresPage {
  data: PlatformStore[];
  total: number;
  page: number;
  pageSize: number;
  counts: { all: number; paid: number };
}

/** Every store with its subscription; the API answers 403 to anyone but a platform admin. */
export const fetchPlatformStores = (page: number, paid: boolean) => api<PlatformStoresPage>('GET', `/admin/subscription/stores?page=${page}${paid ? '&paid=1' : ''}`);
