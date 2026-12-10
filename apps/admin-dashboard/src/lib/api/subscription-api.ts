import { api } from '@/lib/api/client';

/** One subscription plan (owner 2026-12-10): 3, 6 (+1 gift) or 9 (+3 gift) months, every feature in each. */
export interface Plan {
  id: '3m' | '6m' | '9m';
  paidMonths: number;
  giftMonths: number;
  months: number;
  price: number;
  perMonth: number;
  /** EGP saved against the same months on the 3-month plan. */
  saving: number;
  /** Renews at an older, lower price this store paid before. */
  locked: boolean;
  /** Buying it keeps the price on renewal. */
  locksPrice: boolean;
}

/** The store's subscription to CoCo Orders, paid through EasyKash (owner only). */
export interface Subscription {
  /** When the subscription (or the free week) ends. */
  paidUntil: string | null;
  active: boolean;
  /** The 9-month plan's price in EGP. */
  price: number;
  plans: Plan[];
  /** In the free week, never paid. */
  trial: boolean;
  /** The newest payment while unpaid and inside its 3-hour window; the page counts down to expiresAt. */
  waiting: { method: PayMethod; amount: number; mobile: string; createdAt: string; expiresAt: string } | null;
}

export const fetchSubscription = () => api<Subscription>('GET', '/admin/subscription');

/** The payment ways offered (owner 2026-12-07); the API maps each to its EasyKash option. */
export type PayMethod = 'card' | 'wallet' | 'fawry' | 'aman' | 'applepay';

/** Opens a payment on EasyKash for one way; the answer is the hosted page the owner goes to. */
export const startSubscriptionPayment = (plan: string, mobile: string, method: PayMethod) => api<{ url: string }>('POST', '/admin/subscription/pay', { plan, mobile, method });

/** «تصميم متجرك»: a subscribed store's request to the platform team (owner 2026-12-07). */
export interface DesignRequest {
  id: string;
  link: string;
  images: string[];
  notes: string;
  status: 'new' | 'in_progress' | 'done' | 'rejected';
  reply: string;
  createdAt: string;
  updatedAt: string;
}

export const fetchDesignRequests = () => api<{ data: DesignRequest[] }>('GET', '/admin/design-requests');
export const sendDesignRequest = (link: string, images: string[], notes: string) => api<DesignRequest>('POST', '/admin/design-requests', { link, images, notes });

/** One payment in the store's own payment log. */
export interface SubscriptionPayment {
  id: string;
  amount: number;
  status: 'paid' | 'pending' | 'expired';
  method: string;
  easykashRef: string;
  createdAt: string;
  paidAt: string | null;
}

export const fetchSubscriptionPayments = () => api<{ data: SubscriptionPayment[] }>('GET', '/admin/subscription/payments');
