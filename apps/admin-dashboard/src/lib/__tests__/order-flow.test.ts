import { describe, expect, it } from 'vitest';
import { availableActions, checkAction, isShipped, refundDue } from '@/lib/order-flow/rules';
import { renderMessage, templateOf, DEFAULT_MESSAGES } from '@/lib/order-flow/messages';
import { rateText } from '@/lib/customer-tier';
import type { FullOrder } from '@/types';

const order = (extra: Partial<FullOrder> = {}) =>
  ({
    orderNumber: 'OR-1001',
    customerName: 'منى',
    customerGovernorate: 'القاهرة',
    customerArea: ' ',
    customerAddress: 'شارع 9',
    items: [
      { name: 'قميص', variant: 'أحمر', quantity: 2 },
      { name: 'حزام', quantity: 1 },
    ],
    shippingFee: 0,
    total: 450,
    paymentPlan: 'cod',
    deliveryStatus: 'pending',
    ...extra,
  }) as unknown as FullOrder;

describe('order steps come only from the server', () => {
  const o = order({
    actions: [
      { id: 'confirm', label: 'تأكيد', group: 'delivery', tone: 'primary' },
      { id: 'refund', label: 'رد', group: 'money', tone: 'primary', needsPin: true, blocked: 'لا يوجد مبلغ' },
      { id: 'unknown_step', label: 'x', group: 'delivery', tone: 'normal' },
    ],
  } as Partial<FullOrder>);

  it('lists known steps only, by group', () => {
    expect(availableActions(o).map((a) => a.rule.id)).toEqual(['confirm', 'refund']);
    expect(availableActions(o, 'money').map((a) => a.rule.id)).toEqual(['refund']);
    expect(availableActions(order())).toEqual([]);
  });
  it('explains why a step cannot run', () => {
    expect(checkAction(o, 'confirm')).toBeUndefined();
    expect(checkAction(o, 'refund')).toBe('لا يوجد مبلغ');
    expect(checkAction(o, 'ship')).toBeTruthy();
  });
  it('reads shipped state and refund due', () => {
    expect(isShipped(order({ deliveryStatus: 'delivered' }))).toBe(true);
    expect(isShipped(order())).toBe(false);
    expect(refundDue(order())).toBe(0);
  });
});

describe('confirmation messages', () => {
  it('fills every placeholder', () => {
    const text = renderMessage('{name} {store} {order} {shipping} {payment} {address} {other}\n{items}', 'متجر', order());
    expect(text).toContain('منى متجر OR-1001 مجاني الدفع عند الاستلام القاهرة، شارع 9 {other}');
    expect(text).toContain('- قميص (أحمر) × 2\n- حزام × 1');
  });
  it('says the deposit and the wallet', () => {
    expect(renderMessage('{payment}', 's', order({ paymentPlan: 'wallet', paymentChannel: 'InstaPay' } as Partial<FullOrder>))).toContain('InstaPay');
    expect(renderMessage('{payment}', 's', order({ paymentPlan: 'deposit', depositAmount: 100 } as Partial<FullOrder>))).toContain('مقدمًا');
  });
  it('falls back to the default template when empty', () => {
    expect(templateOf('  ', 'message')).toBe(DEFAULT_MESSAGES.message);
    expect(templateOf('مرحبا', 'message')).toBe('مرحبا');
  });
});

describe('customer rate text', () => {
  it('is empty for a new customer', () => {
    expect(rateText()).toBe('');
    expect(rateText({ delivered: 0, refused: 0, returned: 0, refused30d: 0, rate: null, returnRate: 0, tier: 'new' })).toBe('');
  });
  it('shows received out of total', () => {
    expect(rateText({ delivered: 8, refused: 2, returned: 0, refused30d: 0, rate: 80, returnRate: 0, tier: 'good' })).toBe('استلم 8 من 10 • 80%');
  });
});
