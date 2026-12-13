import { beforeEach, expect, it, vi } from 'vitest';

const { importImage, saveOldLinks, saveProduct } = vi.hoisted(() => ({ importImage: vi.fn(), saveOldLinks: vi.fn(), saveProduct: vi.fn() }));
vi.mock('@/lib/api/uploads-api', () => ({ importImage }));
vi.mock('@/lib/api/old-links-api', () => ({ saveOldLinks }));
vi.mock('@/lib/products-store', () => {
  const saved: { id: string; name: string; code: string }[] = [];
  saveProduct.mockImplementation(async (_: undefined, p: { name: string; code: string }) => void saved.push({ ...p, id: 'server-id' }));
  return { productsStore: { getAll: () => saved }, saveProduct };
});

import { PRODUCT_IMPORT, readProducts } from '@/components/products/product-import';

const row = (o: Record<string, string>) => ({ 'اسم المنتج': '', السعر: '', المتغير: '', 'كود المنتج': '', 'روابط الصور': '', 'الرابط القديم': '', ...o });

beforeEach(() => {
  importImage.mockReset();
  saveOldLinks.mockReset();
});

it('joins the lines that repeat only the product link, and gathers their pictures', () => {
  const rows = readProducts([
    row({ 'اسم المنتج': 'قميص', السعر: '450', المتغير: 'L', 'الرابط القديم': 'shirt', 'روابط الصور': 'https://a.test/1.jpg' }),
    row({ السعر: '450', المتغير: 'XL', 'الرابط القديم': 'shirt', 'روابط الصور': 'https://a.test/2.jpg, https://a.test/1.jpg' }),
    row({ 'الرابط القديم': 'shirt', 'روابط الصور': 'https://a.test/3.jpg' }),
    row({ 'الرابط القديم': 'unknown', السعر: '10' }),
  ]);
  expect(rows).toHaveLength(2);
  expect(rows[0].value?.product.variants.map((v) => v.name)).toEqual(['L', 'XL']);
  expect(rows[0].value?.pictures).toEqual(['https://a.test/1.jpg', 'https://a.test/2.jpg', 'https://a.test/3.jpg']);
  expect(rows[0].value?.oldLinks).toEqual(['/products/shirt', '/product/shirt']);
  expect(rows[1].error).toBe('اكتب اسم المنتج.');
});

it('saves the product with the pictures that were copied, and its old link to the saved id', async () => {
  importImage.mockImplementation((u: string) => (u.endsWith('1.jpg') ? Promise.resolve('https://img.test/new.webp') : Promise.reject(new Error('gone'))));
  const [r] = readProducts([
    row({ 'اسم المنتج': 'محفظة', السعر: '300', 'روابط الصور': 'https://a.test/1.jpg https://a.test/2.jpg', 'الرابط القديم': 'https://old.test/p/wallet' }),
  ]);
  const result = await PRODUCT_IMPORT.save!(r.value!);
  expect(saveProduct.mock.calls[0][1]).toMatchObject({ name: 'محفظة', images: ['https://img.test/new.webp'] });
  expect(saveOldLinks).toHaveBeenCalledWith([{ from: 'https://old.test/p/wallet', to: '/product/server-id' }]);
  expect(result).toEqual({ note: expect.stringContaining('1 من 2') });
});
