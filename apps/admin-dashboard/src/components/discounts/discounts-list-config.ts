import { TABLE_PAGE_SIZE } from '@/components/data-table';
import type { CsvColumn } from '@/components/data-table';
import { DISCOUNT_STATES, discountStateOf, discountValueLabel, type Discount, type DiscountState, type DiscountType } from '@/lib/discounts-store';
import { numberMatches } from '@/lib/record-numbers';

export const PAGE_SIZE = TABLE_PAGE_SIZE;
export const getDiscountId = (d: Discount) => d.id;
export const stateOf = (d: Discount) => DISCOUNT_STATES.find((s) => s.id === discountStateOf(d))!;
export const typeLabel = (t: DiscountType) => (t === 'percent' ? 'نسبة مئوية' : 'مبلغ ثابت');
export const dateLabel = (iso?: string) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
export const periodLabel = (d: Discount) => (d.startsAt || d.endsAt ? `${dateLabel(d.startsAt) || 'الآن'} - ${dateLabel(d.endsAt) || 'بلا نهاية'}` : 'دائم');

/** Whether a code passes the state tab, the type filter and the search (number, code). */
export function matchesDiscount(d: Discount, tab: 'all' | DiscountState, type: 'all' | DiscountType, search: string): boolean {
  const q = search.trim().toUpperCase();
  if (tab !== 'all' && discountStateOf(d) !== tab) return false;
  if (type !== 'all' && d.type !== type) return false;
  if (q && !numberMatches(d.number, q) && !d.code.includes(q)) return false;
  return true;
}

export const DISCOUNT_CSV_COLUMNS: CsvColumn<Discount>[] = [
    { header: 'الكود', value: (d) => d.code },
    { header: 'نوع الخصم', value: (d) => typeLabel(d.type) },
    { header: 'قيمة الخصم', value: (d) => discountValueLabel(d) },
    { header: 'أقل قيمة للمنتجات', value: (d) => d.minSubtotal ?? '' },
    { header: 'مرات الاستخدام', value: (d) => d.used },
    { header: 'أقصى استخدام', value: (d) => d.maxUses ?? 'بلا حد' },
    { header: 'المدة', value: (d) => periodLabel(d) },
    { header: 'الحالة', value: (d) => stateOf(d).label },
];
