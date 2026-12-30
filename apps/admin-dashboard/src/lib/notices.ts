import {
  AlertTriangle,
  Ban,
  Bell,
  CalendarClock,
  CheckCircle2,
  CircleDollarSign,
  Globe,
  HandCoins,
  MessageCircle,
  PackageCheck,
  PackageMinus,
  PackageX,
  Palette,
  PlugZap,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Truck,
  Undo2,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api/client';
import { lastSeen, remember } from '@/lib/last-seen';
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
  transfer_unmatched: { icon: HandCoins, tone: 'text-amber-700 bg-amber-50' },
  design: { icon: Palette, tone: 'text-[var(--c-brand)] bg-[var(--c-brand-soft)]' },
  carrier_link: { icon: Truck, tone: 'text-rose-700 bg-rose-50' },
  carrier_short: { icon: HandCoins, tone: 'text-rose-700 bg-rose-50' },
  pay_phone: { icon: Smartphone, tone: 'text-rose-700 bg-rose-50' },
  domain: { icon: Globe, tone: 'text-rose-700 bg-rose-50' },
  webhook: { icon: PlugZap, tone: 'text-rose-700 bg-rose-50' },
  cart_recovered: { icon: ShoppingCart, tone: 'text-[var(--c-brand)] bg-[var(--c-brand-soft)]' },
};

/** Tells the bell to read again (a live notification, or the live stream came back). */
export const noticesChanged = createSignal();

/** A notification that just happened: the bell, its page and the side menu read again; no floating toast (owner, 2026-12-10). */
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
  /** Unread notifications per tab of the notifications page (`groups` in notify.go). */
  byGroup: Record<string, number>;
  /** Older ones are left: read them with before (the last id). */
  more?: boolean;
}

const EMPTY: NoticesAnswer = { data: [], unread: 0, byPage: {}, byGroup: {} };

/** The last unread count of every page, so opening a record asks the server only when something waits. */
let lastByPage: Record<string, number> | null = null;

let asked = 0;
let counted = 0;

const inFlight = new Map<string, Promise<NoticesAnswer>>();

/** One tab's notifications ('' for all), and the unread count of every page and tab.
 * The bell, the menu and the page ask together: one request answers all of them. One asked a moment
 * later gets its own: the running one may have been read before what just changed. */
export const fetchNotices = (group: string, before = 0) => {
  const q = new URLSearchParams();
  if (group) q.set('group', group);
  if (before) q.set('before', String(before));
  const key = q.toString();
  const running = inFlight.get(key);
  if (running) return running;
  const mine = ++asked;
  const request: Promise<NoticesAnswer> = api<NoticesAnswer>('GET', `/admin/notifications${key ? `?${key}` : ''}`)
    .then((a) => {
      // An older request that answers late never replaces the counts of a newer one.
      if (mine > counted) {
        counted = mine;
        lastByPage = a.byPage;
      }
      return a;
    })
    .finally(() => inFlight.get(key) === request && inFlight.delete(key));
  inFlight.set(key, request);
  setTimeout(() => inFlight.get(key) === request && inFlight.delete(key), 50);
  return request;
};

/** Marks these notifications read, or with no ids every one of the tab ('' for all). */
export const markNoticesRead = (ids: number[], group = '') => api('POST', '/admin/notifications/read', { ids, group });

/** The user opened a record: its own notifications are read, without a press on the bell. */
export async function markRecordRead(path: string) {
  const record = path.replace(/\/edit$/, '');
  if (record.split('/').length < 3) return; // a list, not a record
  const page = noticePage(record);
  const waiting = lastByPage ?? (await fetchNotices('')).byPage;
  // A store order held for review rings on the suspect orders page.
  if (waiting[page] || (page === 'orders' && waiting['suspect-orders'])) await api('POST', '/admin/notifications/read', { record });
}

/** Reads one tab's notifications ('' for all) and reads again on every live notification. */
export function useNotices(group: string) {
  // What was read before shows at once; a tab not opened yet still has the counts.
  const key = `notices:${group}`;
  const [answer, setAnswer] = useState<NoticesAnswer>(() => lastSeen<NoticesAnswer>(key) ?? { ...EMPTY, ...lastSeen<NoticesAnswer>('notices:'), data: [], more: false });
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(!lastSeen(key));
  const ticket = useRef(0);
  const load = useCallback(async () => {
    const mine = ++ticket.current;
    if (!lastSeen(key)) setLoading(true);
    try {
      const next = await fetchNotices(group);
      if (mine !== ticket.current) return;
      remember(key, next);
      // Older rows already opened by «عرض المزيد» stay under the fresh first page, so the place in the list is kept.
      const oldest = next.data[next.data.length - 1]?.id ?? 0;
      setAnswer((a) => {
        const older = next.more ? a.data.filter((n) => n.id < oldest) : [];
        return older.length ? { ...next, data: [...next.data, ...older], more: a.more } : next;
      });
      setFailed(false);
    } catch {
      // A member without access or a short network loss: the list stays as it was, and says it failed.
      if (mine === ticket.current) setFailed(true);
    } finally {
      if (mine === ticket.current) setLoading(false);
    }
  }, [group, key]);
  useEffect(() => {
    void load();
    // New notifications arrive live; while the stream is down the live view emits noticesChanged.
    const off = noticesChanged.subscribe(() => void load());
    return () => {
      off();
    };
  }, [load]);
  // «عرض المزيد»: the next older ones are added under the list; a live change reads the first page again.
  const loadMore = useCallback(async () => {
    const last = answer.data[answer.data.length - 1];
    if (!last) return;
    const mine = ticket.current;
    try {
      const next = await fetchNotices(group, last.id);
      if (mine !== ticket.current) return;
      setAnswer((a) => ({ ...next, data: [...a.data, ...next.data.filter((n) => !a.data.some((m) => m.id === n.id))] }));
    } catch {
      if (mine === ticket.current) setFailed(true);
    }
  }, [answer.data, group]);
  /** These were marked read (none named: all of them): shown at once, then the counts are read again. */
  const marked = useCallback(
    (ids: number[]) => {
      const at = new Date().toISOString();
      setAnswer((a) => ({ ...a, data: a.data.map((n) => (n.readAt || (ids.length && !ids.includes(n.id)) ? n : { ...n, readAt: at })) }));
      void load();
    },
    [load],
  );
  return { ...answer, failed, loading, reload: load, loadMore, marked };
}
