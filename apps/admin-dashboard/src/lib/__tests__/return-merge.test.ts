import { expect, it } from 'vitest';
import { mergeLines, startStatus, type LineDraft } from '@/components/returns/wizard/return-wizard-logic';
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

// Free return shipping with a typed customer share would charge the customer more than shipping costs.
it('refuses a customer shipping share above the shipping cost, even when shipping is free', async () => {
  const { validateStep } = await import('@/components/returns/wizard/return-wizard-logic');
  expect(validateStep('money', { hasOrder: true, chosen: [], type: 'return', share: 50, shipping: 0 }).share).toBeTruthy();
  expect(validateStep('money', { hasOrder: true, chosen: [], type: 'return', share: 0, shipping: 0 })).toEqual({});
  expect(validateStep('money', { hasOrder: true, chosen: [], type: 'return', share: 30, shipping: 60 })).toEqual({});
});

// Changing a piece back from customer-damaged must drop the typed surcharge with its field.
it('sends an inspection surcharge only with a customer-damaged piece', async () => {
  const { inspectionSurcharge } = await import('@/lib/returns-store');
  expect(inspectionSurcharge([{ condition: 'good' }], 50)).toBeUndefined();
  expect(inspectionSurcharge([{ condition: 'damaged' }], 50)).toBeUndefined();
  expect(inspectionSurcharge([{ condition: 'customer_damaged' }], 50)).toBe(50);
});

// The row's immediate money/status writes run once, however fast the clicks come.
it('guards the return row writes against a double click', async () => {
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const s = readFileSync(join(__dirname, '..', '..', 'components', 'returns', 'ReturnRow.tsx'), 'utf8');
  expect(s).toContain('if (busy.current) return;');
  expect(s).toContain('disabled={writing}');
});

it('never says refused pieces are with the customer', () => {
  expect(startStatus('refusal')).toBe('in_transit');
  expect(startStatus('return')).toBe('awaiting');
  expect(startStatus('exchange')).toBe('awaiting');
});
