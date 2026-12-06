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

/** Opens a payment on EasyKash; the answer is the hosted page the owner goes to. */
export const startSubscriptionPayment = (mobile: string) => api<{ url: string }>('POST', '/admin/subscription/pay', { mobile });
