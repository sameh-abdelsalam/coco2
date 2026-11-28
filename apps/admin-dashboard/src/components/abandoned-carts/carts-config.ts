import type { DateRange } from 'react-day-picker';
import { cn } from 'cn';
import type { CsvColumn } from '@/components/data-table';
import { CART_STATUSES, CART_STEPS, cartValue, type AbandonedCart, type CartStatus } from '@/lib/abandoned-carts-store';
import { numberMatches } from '@/lib/record-numbers';

export const getCartId = (c: AbandonedCart) => c.id;
export const statusOf = (id: CartStatus) => CART_STATUSES.find((s) => s.id === id)!;

export const PERIODS = [
  { id: 'today', label: 'اليوم', days: 1 },
  { id: '7', label: 'آخر 7 أيام', days: 7 },
  { id: '30', label: 'آخر 30 يومًا', days: 30 },
  { id: 'all', label: 'كل الفترات', days: 0 },
] as const;
export type PeriodId = (typeof PERIODS)[number]['id'] | 'custom';

/** Whether a cart's last activity falls in the chosen period (or custom range). */
export function inPeriod(c: AbandonedCart, period: PeriodId, customRange: DateRange | undefined): boolean {
  const t = new Date(c.lastActivity).getTime();
  if (period === 'custom') {
    if (!customRange?.from) return true;
    const from = new Date(customRange.from).setHours(0, 0, 0, 0);
    const to = new Date(customRange.to ?? customRange.from).setHours(23, 59, 59, 999);
    return t >= from && t <= to;
  }
  const days = PERIODS.find((p) => p.id === period)!.days;
  if (!days) return true;
  const start = days === 1 ? new Date().setHours(0, 0, 0, 0) : Date.now() - days * 86400_000;
  return t >= start;
}

/** Whether a cart passes the status tab and the search (number, name, phone). */
export function matchesCart(c: AbandonedCart, tab: 'all' | CartStatus, search: string): boolean {
  if (tab !== 'all' && c.status !== tab) return false;
  const q = search.trim().toLowerCase();
  if (q && !numberMatches(c.number, q) && !c.customerName.toLowerCase().includes(q) && !c.phone.includes(q.replace(/\D/g, '') || '\u0000')) return false;
  return true;
}

export const activityLabel = (iso: string) =>
  new Date(iso).toLocaleString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });

export const CART_CSV_COLUMNS: CsvColumn<AbandonedCart>[] = [
  { header: 'العميل', value: (c) => c.customerName },
  { header: 'الموبايل', value: (c) => c.phone },
  { header: 'القيمة', value: (c) => cartValue(c) },
  { header: 'المصدر', value: (c) => sourceLabel(c) },
  { header: 'الحملة', value: (c) => c.attribution?.campaign ?? '' },
  { header: 'وصل إلى', value: (c) => (c.step ? CART_STEPS[c.step] : '') },
  { header: 'الأولوية', value: (c) => c.score ?? '' },
  { header: 'الرسائل المرسلة', value: (c) => c.messagesSent ?? 0 },
  { header: 'آخر نشاط', value: (c) => activityLabel(c.lastActivity) },
  { header: 'الحالة', value: (c) => statusOf(c.status).label },
];

/** Order source ids (from the visit's ad) in the merchant's words. */
const SOURCE_LABELS: Record<string, string> = { meta: 'ميتا', tiktok: 'تيك توك', google: 'جوجل', snapchat: 'سناب شات', whatsapp: 'واتساب', direct: 'بدون إعلان' };
export const sourceLabel = (c: AbandonedCart) => (c.source ? SOURCE_LABELS[c.source] ?? c.source : 'بدون إعلان');

/** The follow-up score's color: green worth a call, amber maybe, grey low. */
export const scoreColor = (score: number) => (score >= 70 ? 'text-[#15803D]' : score >= 40 ? 'text-amber-700' : 'text-[#737373]');

/** Default recovery texts, used when the merchant leaves a message empty. */
export const DEFAULT_FIRST = 'مرحبًا {name}، لاحظنا أنك تركت منتجات في سلتك في {store}. أكمل طلبك من هنا: {link}';
export const DEFAULT_SECOND = 'مرحبًا {name}، ما زالت منتجاتك محجوزة لك في {store}. أكمل طلبك الآن: {link}';
export const DEFAULT_THIRD = 'مرحبًا {name}، هذه آخر رسالة عن سلتك في {store}. منتجاتك ما زالت في انتظارك: {link}';
export const DEFAULT_TEXTS = [DEFAULT_FIRST, DEFAULT_SECOND, DEFAULT_THIRD];
export const MESSAGE_TITLES = ['الرسالة الأولى', 'الرسالة الثانية', 'الرسالة الثالثة'];

/** A period or coupon chip, filled green when chosen. */
export const chipCls = (active: boolean) =>
  cn(
    'motion-micro px-3 py-1.5 rounded-control text-xs font-bold border cursor-pointer inline-flex items-center gap-1.5',
    active ? 'bg-[#0F9D58] text-white border-transparent' : 'bg-white text-[#333333] border-[#C8C8C8] hover:bg-[#EAF7F0]',
  );
