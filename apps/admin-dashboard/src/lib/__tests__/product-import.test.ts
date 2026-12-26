import { beforeEach, expect, it, vi } from 'vitest';

const { importImage, saveOldLinks, saveProduct, ensureCategory, saved } = vi.hoisted(() => ({
  importImage: vi.fn(),
  saveOldLinks: vi.fn(),
  saveProduct: vi.fn(),
  ensureCategory: vi.fn(),
  saved: [] as { id: string; name: string; code: string }[],
}));
vi.mock('@/lib/api/uploads-api', () => ({ importImage }));
vi.mock('@/lib/api/old-links-api', () => ({ saveOldLinks }));
vi.mock('@/lib/categories-store', () => ({ ensureCategory, UNCATEGORIZED: 'بدون تصنيف' }));
vi.mock('@/lib/products-store', () => ({ productsStore: { getAll: () => saved }, saveProduct }));

import { readProducts, saveImported } from '@/components/products/product-import';
import { COLUMNS, productTemplate, TEMPLATE_EXAMPLE, TEMPLATE_HEADERS, type ColumnKey } from '@/components/products/product-template';
import { linkRows, needsStock, askedCurrencies } from '@/components/products/store-link';
import type { RemoteProduct, RemoteStore } from '@/lib/api/store-import-api';
import { readSheetFile } from '@/lib/sheets/read';

type Cells = Partial<Record<ColumnKey, string | number>>;
const row = (o: Cells) => Object.fromEntries((Object.keys(COLUMNS) as ColumnKey[]).map((k) => [COLUMNS[k], String(o[k] ?? '')]));
const read = (...rows: Cells[]) => readProducts(rows.map(row));

beforeEach(() => {
  saved.length = 0;
  importImage.mockReset();
  saveOldLinks.mockReset().mockResolvedValue(undefined);
  ensureCategory.mockReset().mockResolvedValue(undefined);
  saveProduct.mockReset().mockImplementation(async (_: undefined, p: { name: string; code: string }) => void saved.push({ ...p, id: 'server-id' }));
});

it('the example of the template is read without a single problem', () => {
  const rows = read(...TEMPLATE_EXAMPLE);
  expect(rows.map((r) => r.error)).toEqual([undefined, undefined]);
  const shirt = rows[0].value!;
  expect(shirt.product.variants.map((v) => [v.name, v.price, v.stock, v.compareAtPrice, v.costPrice])).toEqual([
    ['أبيض / L', 450, 10, 550, 250],
    ['أبيض / XL', 450, 6, 550, 250],
    ['أسود / L', 470, 4, undefined, 250],
  ]);
  expect(shirt.pictures).toHaveLength(2);
  expect(shirt.product.storePage?.features).toEqual([
    { icon: 'sparkles', title: 'خامة قطن', text: 'ناعمة وتسمح بمرور الهواء' },
    { icon: 'sparkles', title: 'غسيل سهل', text: 'في الغسالة على 30 درجة' },
  ]);
  expect(shirt.product.storePage?.faq).toEqual([{ question: 'هل ينكمش بعد الغسيل؟', answer: 'لا، القماش معالج.' }]);
  expect(shirt.product.shipping?.weight).toBe(300);
  expect(rows[1].value?.product).toMatchObject({ name: 'محفظة جلد', hasVariants: false, category: 'إكسسوارات', status: 'published' });
});

it('the downloaded file opens with every column, its required ones marked, and nothing filled', async () => {
  const sheet = await readSheetFile(new File([await productTemplate()], 'coco-products.xlsx'));
  expect(sheet.headers.map((h) => h.replace(/ \*$/, ''))).toEqual(TEMPLATE_HEADERS);
  expect(sheet.headers.filter((h) => h.endsWith('*'))).toHaveLength(4);
  expect(sheet.records).toEqual([]);
});

it('says what is wrong in a line, never guesses', () => {
  const ok = { name: 'كوب', category: 'مطبخ', price: '60', stock: '5' };
  const errorOf = (...rows: Cells[]) => read(...rows)[0].error;
  expect(errorOf({ ...ok, name: '' })).toBe('اكتب اسم المنتج.');
  expect(errorOf({ ...ok, category: '' })).toContain('تصنيف');
  expect(errorOf({ ...ok, price: 'ستون' })).toBe('سعر البيع غير صحيح في سطر 2.');
  expect(errorOf({ ...ok, price: '0' })).toBe('اكتب سعر بيع المنتج.');
  expect(errorOf({ ...ok, stock: '2.5' })).toBe('المخزون غير صحيح في سطر 2.');
  expect(errorOf({ ...ok, stock: '-1' })).toBe('المخزون غير صحيح في سطر 2.');
  expect(errorOf({ ...ok, stock: '' })).toBe('اكتب مخزون المنتج.');
  expect(errorOf({ ...ok, compareAt: '50' })).toContain('أكبر من سعر البيع');
  expect(errorOf({ ...ok, status: 'ربما' })).toContain('منشور أو مسودة');
  expect(errorOf(ok, ok)).toContain('مكرر في سطر 3');
  expect(errorOf(ok, { ...ok, name: '' })).toBe('سطر 3 بلا اسم منتج ولا متغير.');
  expect(errorOf({ ...ok, variant: 'أحمر' }, { price: '60', stock: '1', variant: 'أحمر' })).toBeTruthy();
  expect(errorOf({ ...ok, price: '1,250 ج.م', stock: '٥' })).toBeUndefined();
  saved.push({ id: '1', name: 'كوب', code: 'X' });
  expect(errorOf(ok)).toContain('بهذا الاسم بالفعل');
});

const remote = (o: Partial<RemoteProduct>): RemoteProduct => ({
  name: 'قميص',
  link: 'https://old.test/p/shirt',
  pictures: [],
  variants: [{ price: 100, stock: 5 }],
  currency: 'EGP',
  ...o,
});
const store = (...products: RemoteProduct[]): RemoteStore => ({ label: 'Shopify', currency: '', products, missed: 0, more: false, cut: false });

it('asks for the currency and the stock only when the old website does not say them', () => {
  expect(askedCurrencies(store(remote({})))).toEqual([]);
  expect(needsStock(store(remote({})))).toBe(false);
  expect(askedCurrencies(store(remote({}), remote({ currency: undefined }), remote({ currency: 'USD' }), remote({ currency: 'USD' })))).toEqual(['', 'USD']);
  expect(needsStock(store(remote({ variants: [{ price: 1, stock: null }] })))).toBe(true);
});

it('turns the products of the old website into products here', () => {
  const [r, foreign] = linkRows(
    store(
      remote({
        code: 'S',
        variants: [
          { name: 'أحمر / L', code: 'S', price: 99.5, compareAt: 150, stock: null, picture: 'https://old.test/red.jpg' },
          { name: 'أحمر / XL', code: 'S', price: 99.5, compareAt: 99.5, stock: 0 },
        ],
      }),
      remote({ name: 'عطر', currency: 'SAR', variants: [{ price: 10, compareAt: 20, stock: 1 }] }),
    ),
    { rates: { SAR: 13.3 }, stock: 7 },
  );
  expect(r.value?.product.variants).toMatchObject([
    { name: 'أحمر / L', sku: 'S', price: 99.5, compareAtPrice: 150, stock: 7 },
    { name: 'أحمر / XL', sku: 'S-2', price: 99.5, compareAtPrice: undefined, stock: 0 },
  ]);
  expect(foreign.value?.product).toMatchObject({ hasVariants: false, variants: [{ name: 'أساسي', price: 133, compareAtPrice: 266, stock: 1 }] });
});

it('never gives two products or variants one code, nor one the store has', () => {
  saved.push({ id: '1', name: 'قديم', code: '100', variants: [{ sku: '100' }] } as never);
  const rows = linkRows(
    store(
      remote({ name: 'قميص', code: '100', variants: [{ code: '100', price: 5, stock: 1 }] }),
      remote({
        name: 'قبعة',
        code: 'A',
        variants: [
          { name: 'L', code: 'A-2', price: 5, stock: 1 },
          { name: 'M', price: 5, stock: 1 },
        ],
      }),
    ),
    { rates: {}, stock: 0 },
  );
  expect(rows.map((r) => r.value?.product.code)).toEqual(['100-2', 'A']);
  expect(rows.flatMap((r) => r.value!.product.variants.map((v) => v.sku))).toEqual(['100-2', 'A-2', 'A-2-2']);
});

it('refuses a product with more options than can be moved', () => {
  expect(linkRows(store(remote({ cut: true })), { rates: {}, stock: 0 })[0].error).toContain('100 متغير');
});

it('a line without a name follows the line above it, even when that product was started earlier', () => {
  const rows = read(
    { name: 'قميص', category: 'ملابس', price: 1, stock: 1, variant: 'أبيض', subVariant: 'L' },
    { name: 'بنطلون', category: 'ملابس', price: 2, stock: 1, variant: 'أزرق', subVariant: 'L' },
    { name: 'قميص', price: 1, stock: 1, variant: 'أسود', subVariant: 'L' },
    { price: 1, stock: 1, subVariant: 'XL' },
  );
  expect(rows.map((r) => r.value?.product.variants.map((v) => v.name))).toEqual([['أبيض / L', 'أسود / L', 'أسود / XL'], ['أزرق / L']]);
});

it('saves the product with the pictures that were copied, and its old link to the saved id', async () => {
  importImage.mockImplementation((u: string) => (u.endsWith('gone.jpg') ? Promise.reject(new Error('gone')) : Promise.resolve(u.replace('old.test', 'img.test'))));
  const [r] = linkRows(
    store(
      remote({
        pictures: ['https://old.test/1.jpg', 'https://old.test/gone.jpg'],
        variants: [
          { name: 'L', price: 5, stock: 1, picture: 'https://old.test/1.jpg' },
          { name: 'M', price: 5, stock: 1 },
        ],
      }),
    ),
    { rates: {}, stock: 0 },
  );
  const result = await saveImported(r.value!);
  expect(importImage).toHaveBeenCalledTimes(2); // a picture used twice is copied once
  const sent = saveProduct.mock.calls[0][1];
  expect(sent).toMatchObject({ images: ['https://img.test/1.jpg'], image: 'https://img.test/1.jpg' });
  expect(sent.variants.map((v: { image?: string }) => v.image)).toEqual(['https://img.test/1.jpg', undefined]);
  expect(saveOldLinks).toHaveBeenCalledWith([{ from: 'https://old.test/p/shirt', to: '/product/server-id' }]);
  expect(result).toEqual({ note: expect.stringContaining('1 من 2') });
});

it('adds a new category once for products saved together', async () => {
  let added!: (v: undefined) => void;
  ensureCategory.mockImplementation(() => new Promise((r) => (added = r)));
  const rows = read({ name: 'أ', category: 'جديد', price: 1, stock: 1 }, { name: 'ب', category: 'جديد', price: 1, stock: 1 });
  const both = Promise.all(rows.map((r) => saveImported(r.value!)));
  added(undefined);
  await both;
  expect(ensureCategory).toHaveBeenCalledOnce();
  expect(saveProduct).toHaveBeenCalledTimes(2);
});
