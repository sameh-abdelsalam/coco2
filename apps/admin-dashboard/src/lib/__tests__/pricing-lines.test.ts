import { describe, expect, it } from 'vitest';
import { pricingLines } from '@/lib/order-flow/pricing-lines';
import type { FullOrder } from '@/types';

const base = {
  items: [{ name: 'حقيبة', quantity: 1, unitPrice: 200, variant: '' }],
  itemsCount: 1,
  shippingFee: 50,
  previousDue: 0,
} as unknown as FullOrder;

const sum = (o: FullOrder) => pricingLines(o).reduce((s, l) => s + (l.sign === '-' ? -l.amount : l.amount), 0);

describe('pricingLines', () => {
  it('adds up to the total of a freshly priced order', () => {
    const o = { ...base, total: 250, pricing: { products: 200, shipping: 50, total: 250 } } as unknown as FullOrder;
    expect(sum(o)).toBe(250);
    expect(pricingLines(o).some((l) => l.label.startsWith('تسوية'))).toBe(false);
  });

  it('explains a total a later step lowered, so the lines still add up', () => {
    // The order was priced at 250 and the delivery collected 200 (agreed with the customer).
    const o = { ...base, total: 200, pricing: { products: 200, shipping: 50, total: 250 } } as unknown as FullOrder;
    const lines = pricingLines(o);
    expect(sum(o)).toBe(200);
    expect(lines[lines.length - 1]).toMatchObject({ label: 'تسوية بالنقص', amount: 50, sign: '-' });
  });

  it('keeps an order with no pricing snapshot adding up', () => {
    const o = { ...base, total: 260 } as unknown as FullOrder;
    expect(sum(o)).toBe(260);
    expect(pricingLines(o)[pricingLines(o).length - 1]).toMatchObject({ label: 'تسوية بالزيادة', amount: 10 });
  });
});
