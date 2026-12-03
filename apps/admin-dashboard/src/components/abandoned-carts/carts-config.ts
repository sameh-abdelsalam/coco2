import type { DateRange } from 'react-day-picker';
import type { CsvColumn } from '@/components/data-table';
import { CART_STATUSES, CART_STEPS, cartValue, type AbandonedCart, type CartStatus } from '@/lib/abandoned-carts-store';
import { format, subDays } from 'date-fns';
import { TABLE_PAGE_SIZE } from '@/components/data-table';

export const getCartId = (c: AbandonedCart) => c.id;
export const statusOf = (id: CartStatus) => CART_STATUSES.find((s) => s.id === id)!;

export const PERIODS = [
  { id: 'today', label: 'اليوم', days: 1 },
  { id: '7', label: 'آخر 7 أيام', days: 7 },
  { id: '30', label: 'آخر 30 يومًا', days: 30 },
  { id: 'all', label: 'كل الفترات', days: 0 },
] as const;
export type PeriodId = (typeof PERIODS)[number]['id'] | 'custom';

const ymd = (d: Date) => format(d, 'yyyy-MM-dd');

/**
 * The dates of the chosen period (registered between, inclusive), or null for every period.
 * The list and the report both count carts by the day they were registered.
 */
export function periodDates(period: PeriodId, customRange: DateRange | undefined): { from: string; to: string } | null {
  const today = new Date();
  if (period === 'custom') return customRange?.from ? { from: ymd(customRange.from), to: ymd(customRange.to ?? customRange.from) } : null;
  const days = PERIODS.find((p) => p.id === period)!.days;
  if (!days) return null;
  return { from: ymd(subDays(today, days - 1)), to: ymd(today) };
}

/** The list filters as the query of GET /admin/carts (internal/carts/list.go). */
export function cartListQuery(f: { tab: string; period: PeriodId; customRange?: DateRange; search: string }, page: number, limit = TABLE_PAGE_SIZE): string {
  const q = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (f.tab !== 'all') q.set('tab', f.tab);
  const dates = periodDates(f.period, f.customRange);
  if (dates) {
    q.set('from', dates.from);
    q.set('to', dates.to);
  }
  if (f.search.trim()) q.set('search', f.search.trim());
  return q.toString();
}

export const activityLabel = (iso: string) => new Date(iso).toLocaleString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });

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
export const SOURCE_LABELS: Record<string, string> = { meta: 'ميتا', tiktok: 'تيك توك', google: 'جوجل', snapchat: 'سناب شات', whatsapp: 'واتساب', direct: 'بدون إعلان' };
export const sourceLabel = (c: AbandonedCart) => (c.source ? (SOURCE_LABELS[c.source] ?? c.source) : 'بدون إعلان');

/** The follow-up score's color: green worth a call, amber maybe, grey low. */
export const scoreColor = (score: number) => (score >= 70 ? 'text-[#000000]' : score >= 40 ? 'text-[#000000]' : 'text-[#000000]');

/** Default recovery texts, used when the merchant leaves a message empty. */
export const DEFAULT_FIRST = 'مرحبًا {name}، لاحظنا أنك تركت منتجات في سلتك في {store}. أكمل طلبك من هنا: {link}';
export const DEFAULT_SECOND = 'مرحبًا {name}، ما زالت منتجاتك محجوزة لك في {store}. أكمل طلبك الآن: {link}';
export const DEFAULT_THIRD = 'مرحبًا {name}، هذه آخر رسالة عن سلتك في {store}. منتجاتك ما زالت في انتظارك: {link}';
export const DEFAULT_TEXTS = [DEFAULT_FIRST, DEFAULT_SECOND, DEFAULT_THIRD];
export const MESSAGE_TITLES = ['الرسالة الأولى', 'الرسالة الثانية', 'الرسالة الثالثة'];
