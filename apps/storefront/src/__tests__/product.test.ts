import { describe, expect, it } from 'vitest';
import { filterProducts } from '../coco/product-reads';
import type { ApiProduct } from '../coco/types';
import { mapProduct } from '../services/productService';

const product = (variants: ApiProduct['variants'], priceFrom: number) =>
  ({ id: 'p', number: 'PR-1', name: 'قميص', category: '', images: [], hasVariants: true, variants, priceFrom, available: true }) as ApiProduct;

describe('a product card', () => {
  it('shows the old price of the choice it prices, not of a cheaper sold out one', () => {
    const soldOut = { id: 'a', name: 'S', price: 100, compareAtPrice: 1000, availability: 'sold_out' as const };
    const open = { id: 'b', name: 'M', price: 300, compareAtPrice: 400, availability: 'in_stock' as const };
    expect(mapProduct(product([soldOut, open], 300))).toMatchObject({ priceValue: 300, oldPrice: '400 ج.م', discount: '25%' });
    expect(mapProduct(product([soldOut], 100))).toMatchObject({ oldPrice: '1,000 ج.م', discount: '90%' });
  });
});

describe('the list a small store makes by itself', () => {
  const named = (name: string, priceFrom: number, category = 'ملابس') => mapProduct({ ...product([], priceFrom), id: name, name, category });
  const list = [named('قميص أحمر', 300), named('حذاء', 100, 'أحذية'), named('قميص أزرق', 999.99)];
  const names = (q: Parameters<typeof filterProducts>[1]) => filterProducts(list, q).map((p) => p.title);

  it('finds every word in any order, within the category and the prices', () => {
    expect(names({})).toHaveLength(3);
    expect(names({ search: 'احمر قميص' })).toEqual(['قميص أحمر']);
    expect(names({ category: 'أحذية' })).toEqual(['حذاء']);
    expect(names({ minPrice: 300, maxPrice: 999.99, sort: 'price_desc' })).toEqual(['قميص أزرق', 'قميص أحمر']);
  });
});
