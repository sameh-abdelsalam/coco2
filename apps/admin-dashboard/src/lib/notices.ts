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
import { useCallback, useEffect, useRef, useState } from 'react';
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
  store_order: { icon: ShoppingBag, tone: 'text-[var(--c-brand)] bg-[var(--c-brand-soft)]' },
  order_confirmed: { icon: CheckCircle2, tone: 'text-[var(--c-brand)] bg-[var(--c-brand-soft)]' },
  order_paid: { icon: CircleDollarSign, tone: 'text-[var(--c-brand)] bg-[var(--c-brand-soft)]' },
  order_delivered: { icon: PackageCheck, tone: 'text-[var(--c-brand)] bg-[var(--c-brand-soft)]' },
  order_cancelled: { icon: Ban, tone: 'text-rose-700 bg-rose-50' },
  order_returned: { icon: Undo2, tone: 'text-amber-700 bg-amber-50' },
  order_failed: { icon: AlertTriangle, tone: 'text-rose-700 bg-rose-50' },
  low_stock: { icon: PackageMinus, tone: 'text-amber-700 bg-amber-50' },
  out_of_stock: { icon: PackageX, tone: 'text-rose-700 bg-rose-50' },
  message: { icon: MessageCircle, tone: 'text-[var(--c-brand)] bg-[var(--c-brand-soft)]' },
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

const inFlight = new Map<string, Promise<NoticesAnswer>>();

/** A page's notifications (all of them for '' or home), and every page's unread count.
 * The bell, the menu and the page tab ask together: one request answers all of them. */
export const fetchNotices = (page: string) => {
  const key = page === 'home' ? '' : page;
  const running = inFlight.get(key);
  if (running) return running;
  const request = api<NoticesAnswer>('GET', `/admin/notifications${key ? `?page=${encodeURIComponent(key)}` : ''}`).finally(() => inFlight.delete(key));
  inFlight.set(key, request);
  return request;
};

/** Marks these notifications read, or with no ids every one of the page ('' or home: all). */
export const markNoticesRead = (ids: number[], page = '') => api('POST', '/admin/notifications/read', { ids, page: page === 'home' ? '' : page });

/** Reads a page's notifications and reads again on every live notification. */
export function useNotices(page: string) {
  const [answer, setAnswer] = useState<NoticesAnswer>(EMPTY);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const ticket = useRef(0);
  const load = useCallback(async () => {
    const mine = ++ticket.current;
    setLoading(true);
    try {
      const next = await fetchNotices(page);
      if (mine !== ticket.current) return;
      setAnswer(next);
      setFailed(false);
    } catch {
      // A member without access or a short network loss: the list stays as it was, and says it failed.
      if (mine === ticket.current) setFailed(true);
    } finally {
      if (mine === ticket.current) setLoading(false);
    }
  }, [page]);
  useEffect(() => {
    void load();
    // New notifications arrive live; while the stream is down the live view emits noticesChanged.
    const off = noticesChanged.subscribe(() => void load());
    return () => {
      off();
    };
  }, [load]);
  return { ...answer, failed, loading, reload: load };
}
