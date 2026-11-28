import { TABLE_PAGE_SIZE } from '@/components/data-table';
import type { CsvColumn } from '@/components/data-table';
import { deliveryRateOf, isCustomerBlocked, type Customer } from '@/lib/customers-store';
import { numberMatches } from '@/lib/record-numbers';

export const PAGE_SIZE = TABLE_PAGE_SIZE;
export const getCustomerId = (c: Customer) => c.id;

/** Delivery-rate tiers used by the tabs. */
export type Tier = 'trusted' | 'average' | 'risky';
export const TIERS: { id: Tier; label: string }[] = [
  { id: 'trusted', label: 'موثوق (90% فأكثر)' },
  { id: 'average', label: 'متوسط (75% - 89%)' },
  { id: 'risky', label: 'مخاطرة (أقل من 75%)' },
];
export const tierOf = (rate: number): Tier => (rate >= 90 ? 'trusted' : rate >= 75 ? 'average' : 'risky');

/** The accordion panels of a customer row. */
export type CustomerPanel = 'contact' | 'address' | 'delivery';

/** The blocked tab: customers blocked by hand or by the refusals rule. */
export const BLOCKED_TAB = { id: 'blocked' as const, label: 'محظورون' };
export type CustomerTab = 'all' | Tier | 'blocked';

export type CustomerFilters = { tab: CustomerTab; governorate: string; search: string; autoBlockRefusals: number };

/** Whether a customer passes the tab, the governorate filter and the search (number, name, phones, address). */
export function matchesCustomer(c: Customer, f: CustomerFilters): boolean {
  if (f.tab === 'blocked') {
    if (!isCustomerBlocked(c, f.autoBlockRefusals)) return false;
  } else if (f.tab !== 'all' && tierOf(deliveryRateOf(c)) !== f.tab) return false;
  if (f.governorate !== 'all' && c.governorate !== f.governorate) return false;
  const q = f.search.trim().toLowerCase();
  if (!q) return true;
  const digits = q.replace(/\D/g, '') || '\u0000';
  return (
    numberMatches(c.number, q) ||
    c.name.toLowerCase().includes(q) ||
    c.phone.replace(/\D/g, '').includes(digits) ||
    (c.altPhone ?? '').replace(/\D/g, '').includes(digits) ||
    c.governorate.includes(q) ||
    c.address.toLowerCase().includes(q)
  );
}

/** CSV columns; orders count and purchases come from the orders list. */
export const customerCsvColumns = (ordersCount: (c: Customer) => number, totalSpent: (c: Customer) => number): CsvColumn<Customer>[] => [
  { header: 'العميل', value: (c) => c.name },
  { header: 'الموبايل', value: (c) => c.phone },
  { header: 'موبايل إضافي', value: (c) => c.altPhone ?? '' },
  { header: 'المحافظة', value: (c) => c.governorate },
  { header: 'العنوان', value: (c) => c.address },
  { header: 'نسبة الاستلام', value: (c) => `${deliveryRateOf(c)}%` },
  { header: 'الطلبات', value: (c) => ordersCount(c) },
  { header: 'إجمالي المشتريات', value: (c) => totalSpent(c) },
];
