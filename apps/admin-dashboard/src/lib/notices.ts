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
import { notify, openPage, type NotifyType } from '@/lib/notify';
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

/** Each kind's icon, colors and toast type; the server's kinds are in internal/notify/notify.go. */
export const NOTICE_KINDS: Record<string, { icon: typeof Bell; tone: string; toast: NotifyType }> = {
  store_order: { icon: ShoppingBag, tone: 'text-[#0B5E3B] bg-[#EAF7F0]', toast: 'info' },
  order_confirmed: { icon: CheckCircle2, tone: 'text-[#15803D] bg-[#DCFCE7]', toast: 'success' },
  order_paid: { icon: CircleDollarSign, tone: 'text-[#15803D] bg-[#DCFCE7]', toast: 'success' },
  order_delivered: { icon: PackageCheck, tone: 'text-[#15803D] bg-[#DCFCE7]', toast: 'success' },
  order_cancelled: { icon: Ban, tone: 'text-rose-700 bg-rose-50', toast: 'warning' },
  order_returned: { icon: Undo2, tone: 'text-amber-700 bg-amber-50', toast: 'warning' },
  order_failed: { icon: AlertTriangle, tone: 'text-rose-700 bg-rose-50', toast: 'error' },
  low_stock: { icon: PackageMinus, tone: 'text-amber-700 bg-amber-50', toast: 'warning' },
  out_of_stock: { icon: PackageX, tone: 'text-rose-700 bg-rose-50', toast: 'error' },
  message: { icon: MessageCircle, tone: 'text-[#0B5E3B] bg-[#EAF7F0]', toast: 'info' },
  channel: { icon: PlugZap, tone: 'text-rose-700 bg-rose-50', toast: 'error' },
  billing: { icon: CalendarClock, tone: 'text-amber-700 bg-amber-50', toast: 'warning' },
};

/** Tells the bell to read again (a live notification, or the live stream came back). */
export const noticesChanged = createSignal();

/** A notification that just happened: the bell reads again and a toast shows it once. */
export function showNotice(n: Notice) {
  noticesChanged.emit();
  const type = NOTICE_KINDS[n.kind]?.toast ?? 'info';
  notify[type === 'loading' ? 'info' : type](n.title, {
    description: n.body,
    group: `notice-${n.kind}`,
    action: n.link ? { label: 'فتح', onClick: () => openPage(n.link!) } : undefined,
  });
}
