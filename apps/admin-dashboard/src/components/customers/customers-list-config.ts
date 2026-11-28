import { TABLE_PAGE_SIZE } from '@/components/data-table';
import type { CsvColumn } from '@/components/data-table';
import { deliveryRateOf, type Customer } from '@/lib/customers-store';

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

export type CustomerFilters = { tab: CustomerTab; governorate: string; search: string };

/**
 * The list filters as the query of GET /admin/customers. The server filters, searches, counts and
 * pages (internal/customers/list.go), so a filter covers every customer of the store.
 */
export const customerListQuery = (f: CustomerFilters, page: number, limit = PAGE_SIZE): string => {
  const q = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (f.tab !== 'all') q.set('tab', f.tab);
  if (f.governorate !== 'all') q.set('governorate', f.governorate);
  if (f.search.trim()) q.set('search', f.search.trim());
  return q.toString();
};

/** CSV columns; orders count and purchases are the server's totals of the customer. */
export const CUSTOMER_CSV_COLUMNS: CsvColumn<Customer>[] = [
  { header: 'العميل', value: (c) => c.name },
  { header: 'الموبايل', value: (c) => c.phone },
  { header: 'موبايل إضافي', value: (c) => c.altPhone ?? '' },
  { header: 'المحافظة', value: (c) => c.governorate },
  { header: 'العنوان', value: (c) => c.address },
  { header: 'نسبة الاستلام', value: (c) => `${deliveryRateOf(c)}%` },
  { header: 'الطلبات', value: (c) => c.ordersCount ?? 0 },
  { header: 'إجمالي المشتريات', value: (c) => c.totalSpent ?? 0 },
];
