import type { DateRange } from 'react-day-picker';
import type { CsvColumn } from '@/components/data-table';
import { CART_STATUSES, CART_STEPS, cartValue, type AbandonedCart, type CartStatus } from '@/lib/abandoned-carts-store';
import { addDaysISO, isoDay, todayISO, cairoFormat } from '@/lib/order-dates';
import { TABLE_PAGE_SIZE } from '@/components/data-table';

export const getCartId = (c: AbandonedCart) => c.id;
export const statusOf = (id: CartStatus) =>
  CART_STATUSES.find((s) => s.id === id) ?? { id, label: 'حالة غير معروفة', color: 'text-[var(--c-text-2)]', solid: 'bg-[var(--c-line-strong)]' };

export const PERIODS = [
  { id: 'today', label: 'اليوم', days: 1 },
  { id: '7', label: 'آخر 7 أيام', days: 7 },
  { id: '30', label: 'آخر 30 يومًا', days: 30 },
  { id: 'all', label: 'كل الفترات', days: 0 },
] as const;
export type PeriodId = (typeof PERIODS)[number]['id'] | 'custom';

/**
 * The dates of the chosen period (registered between, inclusive), or null for every period.
 * The list and the report both count carts by the day they were registered.
 */
export function periodDates(period: PeriodId, customRange: DateRange | undefined): { from: string; to: string } | null {
  // Presets count Cairo days (the server's day), never the device's; a picked range is the
  // calendar days the merchant tapped.
  if (period === 'custom') return customRange?.from ? { from: isoDay(customRange.from), to: isoDay(customRange.to ?? customRange.from) } : null;
  const days = PERIODS.find((p) => p.id === period)?.days ?? 0;
  if (!days) return null;
  const today = todayISO();
  return { from: addDaysISO(today, -(days - 1)), to: today };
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

export const activityLabel = (iso: string) => cairoFormat({ timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));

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
export const scoreColor = (score: number) => (score >= 70 ? 'text-[var(--c-brand)]' : score >= 40 ? 'text-amber-700' : 'text-[var(--c-muted)]');

export const MESSAGE_TITLES = ['الرسالة الأولى', 'الرسالة الثانية', 'الرسالة الثالثة'];
