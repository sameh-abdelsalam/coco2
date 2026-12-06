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
