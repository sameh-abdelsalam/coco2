import { api } from '@/lib/api/client';

/** The store's yearly subscription to CoCo Orders, paid through EasyKash (owner only). */
export interface Subscription {
  /** When the paid year ends; null before the first payment. */
  paidUntil: string | null;
  active: boolean;
  /** The yearly price in EGP. */
  price: number;
  /** The newest payment while unpaid and inside its 3-hour window; the page counts down to expiresAt. */
  waiting: { method: PayMethod; amount: number; mobile: string; createdAt: string; expiresAt: string } | null;
}

export const fetchSubscription = () => api<Subscription>('GET', '/admin/subscription');

/** The payment ways offered (owner 2026-12-07); the API maps each to its EasyKash option. */
export type PayMethod = 'card' | 'wallet' | 'fawry' | 'aman' | 'applepay';

/** Opens a payment on EasyKash for one way; the answer is the hosted page the owner goes to. */
export const startSubscriptionPayment = (mobile: string, method: PayMethod) => api<{ url: string }>('POST', '/admin/subscription/pay', { mobile, method });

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
