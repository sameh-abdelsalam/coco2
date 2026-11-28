import { TABLE_PAGE_SIZE } from '@/components/data-table';
import type { CsvColumn } from '@/components/data-table';
import { productPriceRange, productStock, stockStatusOf, type Product, type StockStatus } from '@/lib/products-data';
import { formatMoney as money } from '@/lib/money';
import { numberMatches } from '@/lib/record-numbers';

export const PAGE_SIZE = TABLE_PAGE_SIZE;
export const getProductId = (p: Product) => p.id;

/** Shown instead of a price when the variants of a product do not share one price. */
export const PER_VARIANT = 'لكل متغير سعر';

/** The piece price of a product, or undefined when its variants have different prices. */
export const piecePrice = (p: Product) => {
  const { min, max } = productPriceRange(p);
  if (min !== max) return undefined;
  const before = p.variants.find((x) => x.compareAtPrice && x.compareAtPrice > min)?.compareAtPrice;
  return { price: min, before };
};
export const priceLabel = (p: Product) => {
  const x = piecePrice(p);
  return x ? money(x.price) : PER_VARIANT;
};

export type ProductFilters = { tab: 'all' | StockStatus; stock: 'all' | StockStatus; category: string; search: string };

/** Whether a product passes the tab, the stock and category filters and the search (number, name, codes, variants). */
export function matchesProduct(p: Product, f: ProductFilters): boolean {
  const status = stockStatusOf(productStock(p));
  if (f.tab !== 'all' && status !== f.tab) return false;
  if (f.stock !== 'all' && status !== f.stock) return false;
  if (f.category !== 'all' && p.category !== f.category) return false;
  const q = f.search.trim().toLowerCase();
  if (!q) return true;
  return (
    numberMatches(p.number, q) ||
    p.name.toLowerCase().includes(q) ||
    p.code.toLowerCase().includes(q) ||
    p.variants.some((x) => x.sku.toLowerCase().includes(q) || x.name.toLowerCase().includes(q))
  );
}

export const PRODUCT_CSV_COLUMNS: CsvColumn<Product>[] = [
  { header: 'المنتج', value: (p) => p.name },
  { header: 'كود المنتج', value: (p) => p.code },
  { header: 'الفئة', value: (p) => p.category },
  { header: 'سعر البيع', value: (p) => priceLabel(p) },
  { header: 'المخزون', value: (p) => productStock(p) },
  { header: 'المتغيرات', value: (p) => p.variants.map((x) => `${x.name} (${x.sku})`).join(' | ') },
];
