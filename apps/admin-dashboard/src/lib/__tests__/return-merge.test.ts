import { expect, it } from 'vitest';
import { mergeLines, type LineDraft } from '@/components/returns/wizard/return-wizard-logic';
import { canRecordCaseRefund } from '@/lib/returns-store';

const line = (name: string, ordered: number, quantity: number, include = false): LineDraft => ({
  name,
  ordered,
  unitPrice: 100,
  include,
  quantity,
  condition: 'good',
  newName: name,
  newVariant: '',
  newPrice: 100,
});

// A choice made while the order's other cases load stays; only capped to the pieces still left.
it('keeps the merchant choice when the other cases arrive', () => {
  const prev = [line('قميص', 3, 2, true), line('بنطلون', 1, 1, true)];
  const fresh = [line('قميص', 1, 1)];
  expect(mergeLines(fresh, prev)).toEqual([{ ...line('قميص', 1, 1, true) }]);
});

// A refund lives in the linked order's ledger; an unlinked case must never report one as recorded.
it('records a case refund only when the case is linked to an order', () => {
  expect(canRecordCaseRefund({ orderId: 'order-1' })).toBe(true);
  expect(canRecordCaseRefund({ orderId: undefined })).toBe(false);
  expect(canRecordCaseRefund({})).toBe(false);
});

// An exchange replacement comes from stock: picking a variant with none left must not pass the step.
it('refuses an exchange replacement that is out of stock', async () => {
  const { validateStep } = await import('@/components/returns/wizard/return-wizard-logic');
  const chosen = [{ ...line('قميص', 1, 1, true), newName: 'قميص', newVariant: 'أحمر', newStock: 0 }];
  expect(validateStep('items', { hasOrder: true, chosen, type: 'exchange', share: 0, shipping: 0 }).items).toContain('غير متاحة في المخزون');
  const ok = [{ ...line('قميص', 1, 1, true), newName: 'قميص', newVariant: 'أحمر', newStock: 2 }];
  expect(validateStep('items', { hasOrder: true, chosen: ok, type: 'exchange', share: 0, shipping: 0 })).toEqual({});
});
