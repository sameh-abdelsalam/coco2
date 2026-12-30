import { describe, expect, it } from 'vitest';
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
