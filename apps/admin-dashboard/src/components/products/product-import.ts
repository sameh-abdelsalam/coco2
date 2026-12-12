import { cleanMoney } from '@/lib/sheets/clean';
import type { ImportRow, ImportSpec } from '@/components/common/ImportDialog';
import { cellNumber } from '@/lib/csv';
import { ensureCategory, UNCATEGORIZED } from '@/lib/categories-store';
import { generateProductCode, type Product, type ProductVariant } from '@/lib/products-data';
import { productsStore, saveProduct } from '@/lib/products-store';

/**
 * Importing products from CSV (owner, 2026-11-28). One line per variant: lines with the same
 * product name make one product; a line without a variant is a product sold as one item.
 */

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
};

const yes = (v: string) => !/^(لا|no|false|0)$/i.test(v.trim());

function read(records: Record<string, string>[]): ImportRow<Product>[] {
  const existing = new Set(productsStore.getAll().map((p) => p.name.trim()));
  const groups = new Map<string, { line: number; r: Record<string, string> }[]>();
  records.forEach((r, i) => {
    const name = (r[H.name] ?? '').trim();
    const key = name || `\u0000${i}`;
    groups.set(key, [...(groups.get(key) ?? []), { line: i + 2, r }]);
  });

  const out: ImportRow<Product>[] = [];
  for (const [key, lines] of groups) {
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
    });
  }
  return out.sort((a, b) => a.line - b.line);
}

export const PRODUCT_IMPORT: ImportSpec<Product> = {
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
  },
  title: 'استيراد المنتجات من ملف',
  hint: 'سطر لكل متغير: السطور التي لها نفس اسم المنتج تصبح منتجًا واحدًا بمتغيراته، والسطر بدون متغير منتج بسعر واحد. الفئة غير الموجودة تُضاف تلقائيًا، والصور تُضاف بعد الاستيراد من صفحة المنتج.',
  headers: Object.values(H),
  example: [
    ['قميص قطن', '450', 'ملابس رجالي', 'أبيض / L', '550', '250', '10', '', 'قميص قطن مصري', 'نعم'],
    ['قميص قطن', '450', 'ملابس رجالي', 'أبيض / XL', '550', '250', '6', '', '', 'نعم'],
    ['محفظة جلد', '300', 'إكسسوارات', '', '', '150', '20', '', '', 'نعم'],
  ],
  templateName: 'coco-products-template.csv',
  read,
  save: async (p) => {
    if (p.category !== UNCATEGORIZED) await ensureCategory(p.category);
    return saveProduct(undefined, p);
  },
  noun: 'منتج',
};
