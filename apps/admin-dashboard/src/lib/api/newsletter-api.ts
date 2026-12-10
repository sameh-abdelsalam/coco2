import { api } from '@/lib/api/client';

/** One newsletter subscriber (`/admin/customers/newsletter`, owner 2026-12-10). */
export interface Subscriber {
  id: string;
  email: string;
  phone: string;
  source: string;
  createdAt: string;
}

export const fetchSubscribers = async () => (await api<{ data: Subscriber[] }>('GET', '/admin/customers/newsletter')).data;
export const deleteSubscriber = (id: string) => api('DELETE', `/admin/customers/newsletter/${id}`);
