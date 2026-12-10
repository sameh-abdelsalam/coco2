import {
  AlertTriangle,
  Ban,
  Bell,
  CalendarClock,
  CheckCircle2,
  CircleDollarSign,
  MessageCircle,
  PackageCheck,
  PackageMinus,
  PackageX,
  PlugZap,
  ShoppingBag,
  Undo2,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api/client';
import { createSignal } from '@/lib/signal';

/** One row of the bell (GET /admin/notifications, live event notification.created). */
export interface Notice {
  id: number;
  kind: string;
  title: string;
  body?: string;
  link?: string;
  createdAt: string;
  readAt?: string;
}

/** Each kind's icon and colors; the server's kinds are in internal/notify/notify.go. */
export const NOTICE_KINDS: Record<string, { icon: typeof Bell; tone: string }> = {
  store_order: { icon: ShoppingBag, tone: 'text-[#0B5E3B] bg-[#EAF7F0]' },
  order_confirmed: { icon: CheckCircle2, tone: 'text-[#15803D] bg-[#DCFCE7]' },
  order_paid: { icon: CircleDollarSign, tone: 'text-[#15803D] bg-[#DCFCE7]' },
  order_delivered: { icon: PackageCheck, tone: 'text-[#15803D] bg-[#DCFCE7]' },
  order_cancelled: { icon: Ban, tone: 'text-rose-700 bg-rose-50' },
  order_returned: { icon: Undo2, tone: 'text-amber-700 bg-amber-50' },
  order_failed: { icon: AlertTriangle, tone: 'text-rose-700 bg-rose-50' },
  low_stock: { icon: PackageMinus, tone: 'text-amber-700 bg-amber-50' },
  out_of_stock: { icon: PackageX, tone: 'text-rose-700 bg-rose-50' },
  message: { icon: MessageCircle, tone: 'text-[#0B5E3B] bg-[#EAF7F0]' },
  channel: { icon: PlugZap, tone: 'text-rose-700 bg-rose-50' },
  billing: { icon: CalendarClock, tone: 'text-amber-700 bg-amber-50' },
};

/** Tells the bell to read again (a live notification, or the live stream came back). */
export const noticesChanged = createSignal();

/**
 * A notification that just happened: the bell, the side menu and the page's «الإشعارات» tab read
 * again. No floating toast (owner, 2026-12-10): events live in their page's tab and the bell.
 */
export function showNotice(_n: Notice) {
  noticesChanged.emit();
}

/** The page a notification belongs to: its link's first part, as the server counts it (notify.pageOf). */
export const noticePage = (path: string) => path.split('?')[0].split('/')[1] || 'home';

export interface NoticesAnswer {
  data: Notice[];
  unread: number;
  /** Unread notifications per page (noticePage). */
  byPage: Record<string, number>;
}

const EMPTY: NoticesAnswer = { data: [], unread: 0, byPage: {} };

/** A page's notifications (all of them for '' or home), and every page's unread count. */
export const fetchNotices = (page: string) => api<NoticesAnswer>('GET', `/admin/notifications${page && page !== 'home' ? `?page=${encodeURIComponent(page)}` : ''}`);

/** Marks these notifications read, or with no ids every one of the page ('' or home: all). */
export const markNoticesRead = (ids: number[], page = '') => api('POST', '/admin/notifications/read', { ids, page: page === 'home' ? '' : page });

/** A slow safety read; new notifications arrive live (notification.created). */
const REFRESH_MS = 5 * 60_000;

/** Reads a page's notifications and reads again on every live notification. */
export function useNotices(page: string) {
  const [answer, setAnswer] = useState<NoticesAnswer>(EMPTY);
  const load = useCallback(async () => {
    try {
      setAnswer(await fetchNotices(page));
    } catch {
      // A member without access or a short network loss: the list stays as it was.
    }
  }, [page]);
  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), REFRESH_MS);
    const off = noticesChanged.subscribe(() => void load());
    return () => {
      window.clearInterval(t);
      off();
    };
  }, [load]);
  return { ...answer, reload: load };
}
