import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A delete is announced only after the server answers. ConfirmDialog shows a
 * "تم حذف ..." toast by itself the moment it is confirmed, so every delete
 * that waits on the API must pass doneMessage={false} and say success itself
 * in the answer handler (a refused delete must never read as done).
 */
const SRC = join(__dirname, '..', '..');
const read = (f: string) => readFileSync(join(SRC, f), 'utf8');

const PAGES = [
  'components/abandoned-carts/AbandonedCartsPage.tsx',
  'components/customers/CustomerDetailsPage.tsx',
  'components/customers/CustomersManagementPage.tsx',
  'components/orders/OrderDetailsPage.tsx',
  'components/orders/OrdersManagementPage.tsx',
  'components/products/ProductDetailsPage.tsx',
  'components/products/ProductsManagementPage.tsx',
];

describe('delete success waits for the server', () => {
  it('every delete confirm on these pages turns the instant toast off', () => {
    for (const f of PAGES) {
      const s = read(f);
      const confirms = s.match(/confirmLabel=(?:\{`|\")حذف/g) ?? [];
      const silenced = s.match(/doneMessage=\{false\}/g) ?? [];
      expect(confirms.length, f).toBeGreaterThan(0);
      expect(silenced.length, f).toBeGreaterThanOrEqual(confirms.length);
    }
  });

  it('cancelling a carrier shipment is announced in the answer, not on confirm', () => {
    const s = read('components/orders/OrderShipmentsPanel.tsx');
    expect(s).toContain('doneMessage={false}');
    expect(s).not.toContain('doneMessage="تم إلغاء الشحنة لدى الشركة"');
  });
});
