import { describe, expect, it } from 'vitest';
import { newMain, validateProduct, type ProductFormValues } from '@/components/products/product-draft';

const base = (): ProductFormValues => ({
  name: 'قميص',
  code: 'PRD-1',
  description: '',
  images: [],
  hasVariants: false,
  mains: [newMain()],
  single: { price: '450', compareAt: '', cost: '', stock: '10' },
  subtitle: '',
  shortDescription: '',
  keywords: '',
  seoTitle: '',
  seoDescription: '',
  features: [],
  reasons: [],
  faq: [],
  shippingPolicy: '',
  returnPolicy: '',
  dims: { weight: '', length: '', width: '', height: '' },
  category: 'ملابس',
  published: true,
});

describe('product form validation', () => {
  it('accepts a plain product', () => {
    expect(validateProduct(base())).toEqual({});
  });

  it('a compare-at price that is not above the price is not a discount', () => {
    const v = base();
    v.single.compareAt = '450';
    expect(validateProduct(v).price).toContain('أكبر من سعر البيع');
    v.single.compareAt = '550';
    expect(validateProduct(v)).toEqual({});
  });

  it('duplicate variant names are refused', () => {
    const v = base();
    v.hasVariants = true;
    const m = newMain();
    m.name = 'أبيض';
    m.subs[0] = { ...m.subs[0], name: 'L', price: '450', stock: '3' };
    const m2 = newMain();
    m2.name = 'أبيض';
    m2.subs[0] = { ...m2.subs[0], name: 'L', price: '450', stock: '2' };
    v.mains = [m, m2];
    expect(validateProduct(v).variants).toContain('ألا تتكرر');
  });
});
