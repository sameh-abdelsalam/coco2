import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Order steps that are already running on the server cannot be "cancelled"
 * by closing their window, and one unexpected error never leaves a bulk
 * window stuck busy.
 */
const SRC = join(__dirname, '..', '..');
const read = (f: string) => readFileSync(join(SRC, f), 'utf8');

describe('order action windows while a step runs', () => {
  it('close and Escape are held while busy, and the dialog is labelled', () => {
    for (const f of ['BulkStatusDialog', 'BulkShipDialog', 'OrderActionDialog']) {
      const s = read(`components/orders/actions/${f}.tsx`);
      expect(s, f).toContain('onClose={() => !busyRef.current && onClose()}');
      expect(s, f).toContain('disabled={closing || busy}');
      expect(s, f).toContain('aria-labelledby=');
    }
  });

  it('bulk status frees the window after an unexpected error', () => {
    const s = read('components/orders/actions/BulkStatusDialog.tsx');
    expect(s).toContain('why = errorMessage(e)');
    expect(s).toContain('busyRef.current = false');
  });

  it('clearing the shipping price on an edit is an error, not free shipping', () => {
    const s = read('components/orders/use-order-payment.ts');
    expect(s).toContain("shipping.trim() === ''");
    expect(s).toContain('e.shipping');
  });

  it('the amount collected on delivery comes from the server ledger', () => {
    const s = read('components/orders/OrderPricingPanel.tsx');
    expect(s).toContain('formatMoney(m.dueOnDelivery)');
    expect(s).not.toContain('o.total - m.prepaidRequired');
  });
});
