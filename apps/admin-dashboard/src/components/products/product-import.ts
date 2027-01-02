import type { ImportRow, ImportSpec } from '@/components/common/ImportDialog';
import { saveOldLinks } from '@/lib/api/old-links-api';
import { importImage } from '@/lib/api/uploads-api';
import { ensureCategory, UNCATEGORIZED } from '@/lib/categories-store';
import { downloadBlob } from '@/lib/download';
import { generateProductCode, type Product } from '@/lib/products-data';
import { productsStore, saveProduct } from '@/lib/products-store';
import { cleanMoney } from '@/lib/sheets/clean';
import { StoreLinkImport } from './StoreLinkImport';
import { buildProduct, newMain, newSub, rowKey, validateProduct, type MainVariantDraft, type PriceDraft, type ProductFormValues } from './product-draft';
import { COLUMNS, productTemplate, TEMPLATE_HEADERS, type ColumnKey } from './product-template';

const MAX_PICTURES = 10;

/** A product ready to save, with what is copied from the previous website while saving. */
export interface ImportedProduct {
  product: Product;
  /** Addresses of its pictures on another website. */
  pictures: string[];
  /** The picture of each variant there, in the order of the variants. */
  variantPictures: (string | undefined)[];
  /** Its addresses in the previous store. */
  oldLinks: string[];
}

const linesOf = (v: string) =>
  v
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);

const picturesIn = (v: string) => [...new Set(v.split(/[\s,،]+(?=https?:)|\s+/).filter((x) => /^https?:\/\//i.test(x)))];

/** "الخامة: قطن" is a title and its text; a line without a mark is all title. */
const splitAt = (line: string, mark: RegExp): [string, string] => {
  const at = line.search(mark);
  return at < 0 ? [line, ''] : [line.slice(0, at + 1).trim(), line.slice(at + 1).trim()];
};

/**
 * The filled template as products, checked with the same rules as the add-product page
 * (`validateProduct`, `buildProduct`). A line without a name belongs to the product above it.
 */
export function readProducts(records: Record<string, string>[]): ImportRow<ImportedProduct>[] {
  const existing = new Set(productsStore.getAll().map((p) => p.name.trim()));
  const groups: { name: string; lines: { line: number; at: (k: ColumnKey) => string }[] }[] = [];
  let above: (typeof groups)[number] | undefined;
  records.forEach((r, i) => {
    const at = (k: ColumnKey) => (r[COLUMNS[k]] ?? '').trim();
    const name = at('name');
    // The same name again, even further down, is another variant of the same product.
    let group = name ? groups.find((g) => g.name === name) : above;
    if (!group) groups.push((group = { name, lines: [] }));
    group.lines.push({ line: i + 2, at });
    above = group;
  });

  return groups.map(({ name, lines }, n): ImportRow<ImportedProduct> => {
    const { line, at } = lines[0];
    const label = name || 'بدون اسم';
    const fail = (error: string) => ({ line, label, error });
    if (!name) return fail('اكتب اسم المنتج.');
    if (existing.has(name)) return fail('يوجد منتج بهذا الاسم بالفعل.');

    let problem = '';
    // A filled cell that is not a valid number is an error, never silently dropped.
    const num = (l: (typeof lines)[number], k: ColumnKey, whole = false): string => {
      const v = l.at(k);
      if (!v) return '';
      const value = cleanMoney(v);
      if (value === undefined || value < 0 || (whole && !Number.isInteger(value))) {
        problem ||= `${COLUMNS[k]} غير صحيح في سطر ${l.line}.`;
        return '';
      }
      return String(value);
    };
    const priceOf = (l: (typeof lines)[number]): PriceDraft => ({ price: num(l, 'price'), compareAt: num(l, 'compareAt'), cost: num(l, 'cost'), stock: num(l, 'stock', true) });

    const hasVariants = lines.some((l) => l.at('variant') || l.at('subVariant'));
    const nameless = lines.find((l) => !l.at('name'));
    if (!hasVariants && nameless) return fail(`سطر ${nameless.line} بلا اسم منتج ولا متغير.`);
    if (!hasVariants && lines.length > 1) return fail(`المنتج مكرر في سطر ${lines[1].line} بدون متغير.`);
    const mains: MainVariantDraft[] = [];
    if (hasVariants) {
      for (const l of lines) {
        // A line with only the sub-variant (the size) belongs to the color above it.
        const main = l.at('variant') || mains.at(-1)?.name || '';
        if (!main) problem ||= `اكتب المتغير في سطر ${l.line}.`;
        let group = mains.find((m) => m.name === main);
        if (!group) mains.push((group = { ...newMain(), name: main, subs: [] }));
        group.image ||= picturesIn(l.at('variantPicture'))[0];
        group.subs.push({ ...newSub(), ...priceOf(l), name: l.at('subVariant'), sku: l.at('variantSku') });
      }
    }

    const status = at('status');
    if (status && status !== 'منشور' && status !== 'مسودة') problem ||= `${COLUMNS.status} في سطر ${line}: اكتب منشور أو مسودة.`;
    const values: ProductFormValues = {
      name,
      code: at('code') || generateProductCode(),
      description: at('description'),
      images: [],
      hasVariants,
      mains,
      single: priceOf(lines[0]),
      subtitle: at('subtitle'),
      shortDescription: at('shortDescription'),
      keywords: at('keywords'),
      seoTitle: at('seoTitle'),
      seoDescription: at('seoDescription'),
      features: linesOf(at('features')).map((x) => {
        const [title, text] = splitAt(x, /[:：]/);
        return { key: rowKey(), icon: 'sparkles', title: title.replace(/[:：]$/, '').trim(), text };
      }),
      reasons: linesOf(at('reasons')).map((text) => ({ key: rowKey(), text })),
      faq: linesOf(at('faq')).map((x) => {
        const [question, answer] = splitAt(x, /[؟?]/);
        return { key: rowKey(), question, answer };
      }),
      shippingPolicy: at('shippingPolicy'),
      returnPolicy: at('returnPolicy'),
      dims: { weight: num(lines[0], 'weight', true), length: num(lines[0], 'length'), width: num(lines[0], 'width'), height: num(lines[0], 'height') },
      category: at('category'),
      published: status !== 'مسودة',
    };
    const error = problem || Object.values(validateProduct(values))[0];
    if (error) return fail(error);

    const product = buildProduct(`p_${Date.now()}_${n}`, values);
    return {
      line,
      label: hasVariants ? `${name} (${product.variants.length} متغيرات)` : name,
      value: {
        pictures: picturesIn(lines.map((l) => l.at('pictures')).join('\n')).slice(0, MAX_PICTURES),
        // The variants are built with the address on the other website; the save puts the copy in its place.
        variantPictures: product.variants.map((v) => v.image),
        oldLinks: [],
        product: { ...product, variants: product.variants.map((v) => ({ ...v, image: undefined })) },
      },
    };
  });
}

/** Two products saved at once with one new category add it once. */
const adding = new Map<string, Promise<string | undefined>>();
const categoryOnce = (name: string) => {
  const now = adding.get(name) ?? ensureCategory(name).finally(() => adding.delete(name));
  adding.set(name, now);
  return now;
};

/** Pictures copied at once, by all the products being saved: each is a full picture the browser resizes. */
const PICTURES_AT_ONCE = 5;
let copying = 0;
const waiting: (() => void)[] = [];
async function copyPicture(from: string) {
  if (copying < PICTURES_AT_ONCE) copying++;
  else await new Promise<void>((go) => waiting.push(go)); // takes the place of the one that ends
  try {
    return await importImage(from);
  } finally {
    const next = waiting.shift();
    if (next) next();
    else copying--;
  }
}

/** Saves one product: its category, its pictures copied to the store, then its old address. */
export async function saveImported({ product, pictures, variantPictures, oldLinks }: ImportedProduct) {
  if (product.category !== UNCATEGORIZED) {
    const refused = await categoryOnce(product.category);
    if (refused) return refused;
  }
  const wanted = [...new Set([...pictures, ...variantPictures.filter((x): x is string => !!x)])];
  const copies = new Map<string, string>();
  await Promise.all(
    wanted.map((from) =>
      copyPicture(from).then(
        (to) => copies.set(from, to),
        () => undefined,
      ),
    ),
  );
  const images = pictures.flatMap((p) => copies.get(p) ?? []);
  const variants = product.variants.map((v, i) => ({ ...v, image: copies.get(variantPictures[i] ?? '') }));
  const error = await saveProduct(undefined, { ...product, images, image: images[0], variants });
  if (error) return error;

  const notes: string[] = [];
  if (copies.size < wanted.length) notes.push(`تعذّر نسخ ${wanted.length - copies.size} من ${wanted.length} صور، أضفها من صفحة المنتج.`);
  if (oldLinks.length) {
    // The server gives the product its id: the saved one is in the store now.
    const saved = productsStore.getAll().find((p) => p.name === product.name && p.code === product.code);
    try {
      if (!saved) throw new Error('saved product not found');
      await saveOldLinks(oldLinks.map((from) => ({ from, to: `/product/${saved.id}` })));
    } catch {
      notes.push('تعذّر حفظ رابطه القديم، أضفه من «النقل من متجر سابق» في الإعدادات.');
    }
  }
  return notes.length ? { note: notes.join(' ') } : undefined;
}

export const PRODUCT_IMPORT: ImportSpec<ImportedProduct> = {
  title: 'استيراد المنتجات',
  button: 'استيراد المنتجات',
  hint: 'حمّل ملف Excel الخاص بكوكو أوردرز، واكتب فيه منتجاتك، ثم ارفعه. فيه نفس خانات صفحة إضافة المنتج، وصفحة تشرح كل عمود، وصفحة بها مثال.',
  headers: TEMPLATE_HEADERS,
  example: [],
  templateName: 'coco-products.xlsx',
  ownTemplate: async () => downloadBlob(await productTemplate(), 'coco-products.xlsx'),
  link: StoreLinkImport,
  read: readProducts,
  save: saveImported,
  atOnce: 3,
  noun: 'product',
};
