import { TABLE_PAGE_SIZE } from '@/components/data-table';
import type { CsvColumn } from '@/components/data-table';
import type { Category, CategoryStatus } from '@/lib/categories-store';
import { productPriceRange, type Product } from '@/lib/products-data';
import { CURRENCY } from '@/lib/money';
import { numberMatches } from '@/lib/record-numbers';

export const PAGE_SIZE = TABLE_PAGE_SIZE;
export const getCategoryId = (c: Category) => c.id;

export const STATUSES: { id: CategoryStatus; label: string; color: string }[] = [
  { id: 'published', label: 'ظاهرة في المتجر', color: 'text-[#15803D]' },
  { id: 'hidden', label: 'مخفية', color: 'text-[#737373]' },
];
export const statusOf = (id: CategoryStatus) => STATUSES.find((s) => s.id === id)!;

export const priceLabel = (p: Product) => {
  const { min, max } = productPriceRange(p);
  return min === max ? `${min.toLocaleString('en-US')} ${CURRENCY}` : `${min.toLocaleString('en-US')} - ${max.toLocaleString('en-US')} ${CURRENCY}`;
};

/** Whether a category passes the tab, the status filter and the search (number, name, link). */
export function matchesCategory(c: Category, tab: 'all' | CategoryStatus, status: 'all' | CategoryStatus, search: string): boolean {
  const q = search.trim().toLowerCase();
  if (tab !== 'all' && c.status !== tab) return false;
  if (status !== 'all' && c.status !== status) return false;
  if (q && !numberMatches(c.number, q) && !c.name.toLowerCase().includes(q) && !c.slug.toLowerCase().includes(q)) return false;
  return true;
}

/** CSV columns; the products count comes from the products list. */
export const categoryCsvColumns = (productsCount: (c: Category) => number): CsvColumn<Category>[] => [
  { header: 'الفئة', value: (c) => c.name },
  { header: 'الرابط', value: (c) => c.slug },
  { header: 'عدد المنتجات', value: (c) => productsCount(c) },
  { header: 'الحالة', value: (c) => statusOf(c.status).label },
];
