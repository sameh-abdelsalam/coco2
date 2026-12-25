import type { ImportRow } from '@/components/common/ImportDialog';
import type { RemoteProduct, RemoteStore } from '@/lib/api/store-import-api';
import { UNCATEGORIZED } from '@/lib/categories-store';
import { formatMoney } from '@/lib/money';
import { generateProductCode, type ProductVariant } from '@/lib/products-data';
import { productsStore } from '@/lib/products-store';
import type { ImportedProduct } from './product-import';

/** What the merchant is asked once, only when the old website does not say it. */
export interface LinkAnswers {
  /** Pounds for one unit of each asked currency. */
  rates: Record<string, number>;
  /** Stock of every variant that is sold but has no count on the old website. */
  stock: number;
}

const currencyOf = (store: RemoteStore, p: RemoteProduct) => p.currency || store.currency;

/** The currencies whose rate is asked: every one but the pound, "" for prices with no currency named. */
export const askedCurrencies = (store: RemoteStore) => [...new Set(store.products.map((p) => currencyOf(store, p)))].filter((c) => c !== 'EGP');

/** The code itself, or with the next free number after it: no two products or variants share a code (the server refuses it). */
const free = (code: string, used: Set<string>) => {
  let one = code;
  for (let n = 2; used.has(one); n++) one = `${code}-${n}`;
  used.add(one);
  return one;
};

export const needsStock = (store: RemoteStore) => store.products.some((p) => p.variants.some((v) => v.stock === null));

/** The products of a read store as review lines, ready for the ordinary product save. */
export function linkRows(store: RemoteStore, answers: LinkAnswers): ImportRow<ImportedProduct>[] {
  const now = productsStore.getAll();
  const existing = new Set(now.map((p) => p.name.trim()));
  const codes = new Set(now.map((p) => p.code));
  const skus = new Set(now.flatMap((p) => p.variants.map((v) => v.sku)));
  return store.products.map((r, i) => {
    const line = i + 1;
    if (existing.has(r.name)) return { line, label: r.name, error: 'يوجد منتج بهذا الاسم بالفعل.' };
    if (r.cut) return { line, label: r.name, error: 'له أكثر من 100 متغير، أضفه من صفحة إضافة المنتج.' };
    const currency = currencyOf(store, r);
    const price = (n: number) => (currency === 'EGP' ? Math.round(n * 100) / 100 : Math.round(n * answers.rates[currency]));
    const id = `p_${Date.now()}_${i}`;
    const code = free(r.code || generateProductCode(), codes);
    const hasVariants = r.variants.length > 1 || !!r.variants[0].name;
    const variants = r.variants.map((v, j): ProductVariant => {
      const sku = free(v.code || (hasVariants ? `${code}-${j + 1}` : code), skus);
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
