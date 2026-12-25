import { expect, it } from 'vitest';
import { stockStatusOf } from '@/lib/products-data';
import { settingsStore } from '@/lib/settings-store';

it('low stock follows the limit the store chose for its alert', () => {
  expect([0, 3, 4].map(stockStatusOf)).toEqual(['out_of_stock', 'low_stock', 'in_stock']);
  settingsStore.update('default', (s) => ({ ...s, orderFlow: { ...s.orderFlow, lowStockAt: 10 } }));
  expect([10, 11].map(stockStatusOf)).toEqual(['low_stock', 'in_stock']);
});
