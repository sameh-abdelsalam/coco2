import type { Product } from '@/lib/products-data';

/**
 * Fixed lists for creating orders: Egypt's governorates (names only; prices are always the
 * merchant's own, see shippingQuote) and the product catalog helpers.
 */

export const GOVERNORATES: { name: string }[] = [
  { name: 'القاهرة' },
  { name: 'الجيزة' },
  { name: 'الإسكندرية' },
  { name: 'القليوبية' },
  { name: 'الشرقية' },
  { name: 'الدقهلية' },
  { name: 'الغربية' },
  { name: 'المنوفية' },
  { name: 'البحيرة' },
  { name: 'كفر الشيخ' },
  { name: 'دمياط' },
  { name: 'بورسعيد' },
  { name: 'الإسماعيلية' },
  { name: 'السويس' },
  { name: 'الفيوم' },
  { name: 'بني سويف' },
  { name: 'المنيا' },
  { name: 'أسيوط' },
  { name: 'سوهاج' },
  { name: 'قنا' },
  { name: 'الأقصر' },
  { name: 'أسوان' },
  { name: 'البحر الأحمر' },
  { name: 'مطروح' },
  { name: 'شمال سيناء' },
  { name: 'جنوب سيناء' },
  { name: 'الوادي الجديد' },
];

export interface CatalogProduct {
  id: string;
  name: string;
  variants: string[];
  price: number;
  /** Each variant's own price: a line is priced by the variant chosen, never the cheapest one. */
  prices: Record<string, number>;
  image?: string;
  /** The product code and each variant's SKU and stock, so the order page can search by code (owner, 2026-12-01). */
  code: string;
  skus: Record<string, string>;
  stocks: Record<string, number>;
}

/** Builds the create-order catalog from the shared products store. */
export const toCatalog = (products: Product[]): CatalogProduct[] =>
  products.map((p) => ({
    id: p.id,
    name: p.name,
    variants: p.variants.map((x) => x.name),
    price: p.variants.length ? Math.min(...p.variants.map((x) => x.price)) : 0,
    prices: Object.fromEntries(p.variants.map((x) => [x.name, x.price])),
    image: p.image,
    code: p.code,
    skus: Object.fromEntries(p.variants.map((x) => [x.name, x.sku])),
    stocks: Object.fromEntries(p.variants.map((x) => [x.name, x.stock])),
  }));
