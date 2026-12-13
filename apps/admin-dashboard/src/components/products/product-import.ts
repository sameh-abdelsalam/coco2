import { cleanMoney } from '@/lib/sheets/clean';
import type { ImportRow, ImportSpec } from '@/components/common/ImportDialog';
import { cellNumber } from '@/lib/csv';
import { ensureCategory, UNCATEGORIZED } from '@/lib/categories-store';
import { generateProductCode, type Product, type ProductVariant } from '@/lib/products-data';
import { productsStore, saveProduct } from '@/lib/products-store';
import { saveOldLinks } from '@/lib/api/old-links-api';
import { importImage } from '@/lib/api/uploads-api';

/**
 * Importing products from CSV (owner, 2026-11-28). One line per variant: lines with the same
 * product name make one product; a line without a variant is a product sold as one item.
 * Moving a store in (owner, 2026-12-13): the pictures are copied from their addresses, and the
 * product's address in the previous website opens the new product. Files that write the name once
 * and repeat only the product's link on its other lines are read too.
 */

interface ImportedProduct {
  product: Product;
  pictures: string[];
  oldLinks: string[];
}

const MAX_PICTURES = 10;

/** The picture addresses in a cell: one, or several split by a comma, a space or a line. */
const picturesIn = (cell: string) =>
  cell
    .split(/[\s|;]+|,(?=\s*https?:)/)
    .map((u) => u.trim().replace(/,$/, ''))
    .filter((u) => /^https?:\/\/\S+$/i.test(u));

/** A product's addresses in the previous website; a bare name is what such sites write after /products/ or /product/. */
const oldLinksOf = (cell: string) => {
  const v = cell.trim();
  if (!v) return [];
  return /[/?]/.test(v) ? [v] : [`/products/${v}`, `/product/${v}`];
};

const H = {
  name: 'اسم المنتج',
  price: 'السعر',
  category: 'الفئة',
  variant: 'المتغير',
  compareAt: 'السعر قبل الخصم',
  cost: 'سعر الشراء',
  stock: 'المخزون',
  code: 'كود المنتج',
  description: 'الوصف',
  published: 'منشور',
  // Before the link: a column named "image url" is the picture's.
  pictures: 'روابط الصور',
  oldLink: 'الرابط القديم',
};

const yes = (v: string) => !/^(لا|no|false|0)$/i.test(v.trim());

export function readProducts(records: Record<string, string>[]): ImportRow<ImportedProduct>[] {
  const existing = new Set(productsStore.getAll().map((p) => p.name.trim()));
  const groups = new Map<string, { line: number; r: Record<string, string> }[]>();
  const byLink = new Map<string, string>();
  records.forEach((r, i) => {
    const name = (r[H.name] ?? '').trim();
    const link = (r[H.oldLink] ?? '').trim();
    const key = name || byLink.get(link) || `\u0000${i}`;
    if (name && link) byLink.set(link, name);
    groups.set(key, [...(groups.get(key) ?? []), { line: i + 2, r }]);
  });

  const out: ImportRow<ImportedProduct>[] = [];
  for (const [key, all] of groups) {
    // A line with neither name, price nor variant only adds a picture to its product.
    const lines = all.filter((l, j) => j === 0 || [H.name, H.price, H.variant].some((h) => (l.r[h] ?? '').trim()));
    const name = key.startsWith('\u0000') ? '' : key;
    const line = lines[0].line;
    const label = name || 'بدون اسم';
    const fail = (error: string) => out.push({ line, label, error });
    if (!name) {
      fail('اكتب اسم المنتج.');
      continue;
    }
    if (existing.has(name)) {
      fail('يوجد منتج بهذا الاسم بالفعل.');
      continue;
    }
    const hasVariants = lines.some((l) => (l.r[H.variant] ?? '').trim() !== '');
    if (hasVariants && lines.some((l) => !(l.r[H.variant] ?? '').trim())) {
      fail('اكتب المتغير في كل سطر من سطور هذا المنتج.');
      continue;
    }
    if (!hasVariants && lines.length > 1) {
      fail('المنتج مكرر في أكثر من سطر بدون متغير.');
      continue;
    }
    const code = (lines[0].r[H.code] ?? '').trim() || generateProductCode();
    const id = `p_${Date.now()}_${out.length}`;
    const variants: ProductVariant[] = [];
    let problem = '';
    lines.forEach((l, j) => {
      // "1,250 ج.م" and Arabic digits are read as numbers (flexible import plan).
      const num = (v: string | undefined) => ((v ?? '').trim() === '' ? cellNumber(v ?? '') : (cleanMoney(v ?? '') ?? NaN));
      // A filled cell that is not a valid number is an error, never silently dropped or rounded.
      const filled = (v: string | undefined) => (v ?? '').trim() !== '';
      const price = num(l.r[H.price]);
      const stock = num(l.r[H.stock]);
      const compareAt = num(l.r[H.compareAt]);
      const cost = num(l.r[H.cost]);
      if (!(price > 0)) problem ||= `السعر غير صحيح في سطر ${l.line}.`;
      if (filled(l.r[H.stock]) && !(Number.isInteger(stock) && stock >= 0)) problem ||= `المخزون غير صحيح في سطر ${l.line}.`;
      if (filled(l.r[H.compareAt]) && !(compareAt >= 0)) problem ||= `السعر قبل الخصم غير صحيح في سطر ${l.line}.`;
      if (filled(l.r[H.cost]) && !(cost >= 0)) problem ||= `سعر الشراء غير صحيح في سطر ${l.line}.`;
      variants.push({
        id: `${id}_v${j + 1}`,
        name: hasVariants ? l.r[H.variant].trim() : 'أساسي',
        sku: hasVariants ? `${code}-${j + 1}` : code,
        price,
        stock: Number.isFinite(stock) ? Math.floor(stock) : 0,
        compareAtPrice: compareAt > 0 ? compareAt : undefined,
        costPrice: filled(l.r[H.cost]) && cost >= 0 ? cost : undefined,
      });
    });
    if (problem) {
      fail(problem);
      continue;
    }
    const first = lines[0].r;
    out.push({
      line,
      label: `${name} (${variants.length} ${variants.length === 1 ? 'سعر' : 'متغيرات'})`,
      value: {
        pictures: [...new Set(all.flatMap((l) => picturesIn(l.r[H.pictures] ?? '')))].slice(0, MAX_PICTURES),
        oldLinks: [...new Set(all.flatMap((l) => oldLinksOf(l.r[H.oldLink] ?? '')))],
        product: {
          id,
          name,
          code,
          category: (first[H.category] ?? '').trim() || UNCATEGORIZED,
          description: (first[H.description] ?? '').trim() || undefined,
          images: [],
          hasVariants,
          variants,
          status: (first[H.published] ?? '') === '' || yes(first[H.published]) ? 'published' : 'draft',
        },
      },
    });
  }
  return out.sort((a, b) => a.line - b.line);
}

export const PRODUCT_IMPORT: ImportSpec<ImportedProduct> = {
  synonyms: {
    [H.name]: ['المنتج', 'اسم الصنف', 'الصنف', 'product', 'product name', 'title', 'name'],
    [H.price]: ['سعر البيع', 'price', 'sale price'],
    [H.category]: ['القسم', 'التصنيف', 'category', 'collection'],
    [H.variant]: ['المقاس', 'اللون', 'variant', 'option', 'size', 'color'],
    [H.compareAt]: ['السعر الأصلي', 'compare at price', 'old price', 'regular price'],
    [H.cost]: ['التكلفة', 'cost', 'cost price'],
    [H.stock]: ['الكمية', 'المتاح', 'stock', 'qty', 'quantity', 'inventory'],
    [H.code]: ['الكود', 'sku', 'code', 'barcode'],
    [H.description]: ['description', 'body', 'details'],
    [H.published]: ['published', 'active', 'visible'],
    [H.pictures]: ['الصور', 'الصورة', 'صور المنتج', 'image src', 'images', 'image', 'photo', 'picture'],
    [H.oldLink]: ['رابط المنتج', 'الرابط', 'handle', 'product url', 'permalink', 'url', 'link', 'slug'],
  },
  title: 'استيراد المنتجات من ملف',
  hint: 'سطر لكل متغير: السطور التي لها نفس اسم المنتج تصبح منتجًا واحدًا بمتغيراته، والسطر بدون متغير منتج بسعر واحد. الفئة غير الموجودة تُضاف تلقائيًا، والصور تُنسخ من روابطها. إذا كان متجرك على موقع آخر فاكتب رابط كل منتج فيه، لينتقل من يفتحه إلى المنتج هنا.',
  headers: Object.values(H),
  example: [
    ['قميص قطن', '450', 'ملابس رجالي', 'أبيض / L', '550', '250', '10', '', 'قميص قطن مصري', 'نعم', 'https://example.com/shirt.jpg', 'https://example.com/products/shirt'],
    ['قميص قطن', '450', 'ملابس رجالي', 'أبيض / XL', '550', '250', '6', '', '', 'نعم', '', ''],
    ['محفظة جلد', '300', 'إكسسوارات', '', '', '150', '20', '', '', 'نعم', '', ''],
  ],
  templateName: 'coco-products-template.csv',
  read: readProducts,
  save: async ({ product, pictures, oldLinks }) => {
    if (product.category !== UNCATEGORIZED) await ensureCategory(product.category);
    const copied = await Promise.allSettled(pictures.map(importImage));
    const images = copied.flatMap((c) => (c.status === 'fulfilled' ? [c.value] : []));
    const error = await saveProduct(undefined, { ...product, images });
    if (error) return error;
    const notes: string[] = [];
    if (images.length < pictures.length) notes.push(`تعذّر نسخ ${pictures.length - images.length} من ${pictures.length} صور، أضفها من صفحة المنتج.`);
    if (oldLinks.length) {
      // The server gives the product its id: the saved one is in the store now.
      const saved = productsStore.getAll().find((p) => p.name === product.name && p.code === product.code);
      try {
        if (!saved) throw new Error('saved product not found');
        await saveOldLinks(oldLinks.map((from) => ({ from, to: `/product/${saved.id}` })));
      } catch {
        notes.push('تعذّر حفظ رابطه القديم، أضفه من إعدادات المتجر.');
      }
    }
    return notes.length ? { note: notes.join(' ') } : undefined;
  },
  noun: 'منتج',
};
