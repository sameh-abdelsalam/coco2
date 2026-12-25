import type { ImportRow } from '@/components/common/ImportDialog';
import type { RemoteProduct, RemoteStore } from '@/lib/api/store-import-api';
import { UNCATEGORIZED } from '@/lib/categories-store';
import { formatMoney } from '@/lib/money';
import { generateProductCode, type ProductVariant } from '@/lib/products-data';
import { productsStore } from '@/lib/products-store';
import type { ImportedProduct } from './product-import';

/** What the merchant is asked once, only when the old website does not say it. */
export interface LinkAnswers {
  /** Pounds for one unit of the old store's currency. */
  rate: number;
  /** Stock of every variant that is sold but has no count on the old website. */
  stock: number;
}

const currencyOf = (store: RemoteStore, p: RemoteProduct) => p.currency || store.currency;

/** The currency to ask the rate of: a foreign code, "" when the website names none, undefined when it is pounds. */
export function askedCurrency(store: RemoteStore): string | undefined {
  const foreign = store.products.map((p) => currencyOf(store, p)).find((c) => c !== 'EGP');
  return foreign;
}

export const needsStock = (store: RemoteStore) => store.products.some((p) => p.variants.some((v) => v.stock === null));

/** The products of a read store as review lines, ready for the ordinary product save. */
export function linkRows(store: RemoteStore, answers: LinkAnswers): ImportRow<ImportedProduct>[] {
  const existing = new Set(productsStore.getAll().map((p) => p.name.trim()));
  return store.products.map((r, i) => {
    const line = i + 1;
    if (existing.has(r.name)) return { line, label: r.name, error: 'يوجد منتج بهذا الاسم بالفعل.' };
    const pounds = currencyOf(store, r) === 'EGP';
    const price = (n: number) => (pounds ? Math.round(n * 100) / 100 : Math.round(n * answers.rate));
    const id = `p_${Date.now()}_${i}`;
    const code = r.code || generateProductCode();
    const hasVariants = r.variants.length > 1 || !!r.variants[0].name;
    const codes = new Set<string>();
    const variants = r.variants.map((v, j): ProductVariant => {
      // A code repeated inside the product (or none) gets the product's own code with its place.
      const sku = v.code && !codes.has(v.code) ? v.code : hasVariants ? `${code}-${j + 1}` : code;
      codes.add(sku);
      return {
        id: `${id}_v${j + 1}`,
        name: hasVariants ? v.name || `${j + 1}` : 'أساسي',
        sku,
        price: price(v.price),
        compareAtPrice: v.compareAt && price(v.compareAt) > price(v.price) ? price(v.compareAt) : undefined,
        stock: v.stock ?? answers.stock,
      };
    });
    if (variants.some((v) => !(v.price > 0))) return { line, label: r.name, error: 'السعر غير صحيح.' };
    return {
      line,
      label: `${r.name}${hasVariants ? ` (${variants.length} متغيرات)` : ''}: ${formatMoney(Math.min(...variants.map((v) => v.price)))}`,
      value: {
        pictures: r.pictures,
        variantPictures: r.variants.map((v) => v.picture),
        oldLinks: r.link ? [r.link] : [],
        product: {
          id,
          name: r.name,
          code,
          category: r.category || UNCATEGORIZED,
          description: r.description,
          images: [],
          hasVariants,
          variants,
          status: 'published',
          storePage: { seoTitle: r.seoTitle, seoDescription: r.seoDescription, keywords: r.keywords ?? [] },
          shipping: r.weight ? { weight: r.weight } : undefined,
        },
      },
    };
  });
}
