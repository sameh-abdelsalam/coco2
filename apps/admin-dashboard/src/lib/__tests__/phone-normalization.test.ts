import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A mobile typed with a +20 / 0020 prefix or Arabic digits is the same
 * number: it is checked after normalizePhone and saved in that one form,
 * everywhere a customer or sender number is taken.
 */
const SRC = join(__dirname, '..', '..');
const read = (f: string) => readFileSync(join(SRC, f), 'utf8');

describe('phone numbers are normalized before checking and saving', () => {
  it('no owned form checks the raw typed number', () => {
    for (const f of [
      'components/customers/CreateCustomerPage.tsx',
      'components/orders/CreateOrderPage.tsx',
      'components/orders/use-order-payment.ts',
      'components/orders/actions/money-forms.tsx',
    ]) {
      const s = read(f);
      expect(s, f).not.toMatch(/isEgyptMobile\((phone|altPhone|c\.phone|draft\.phone|senderPhone)\)/);
      expect(s, f).toContain('isEgyptMobile(normalizePhone(');
    }
  });

  it('the customer page saves the normalized numbers and cannot save twice', () => {
    const s = read('components/customers/CreateCustomerPage.tsx');
    expect(s).toContain('normalizePhone(phone)');
    expect(s).toContain('normalizePhone(altPhone)');
    expect(s).toContain('savingRef');
  });
});
