import type { FullOrder, OrderEvent } from '@/types';
import { orderSourceText } from '@/lib/order-sources';

/** Activity log of an order, newest first, starting with its creation. */
export function orderEvents(order: FullOrder): OrderEvent[] {
  const created: OrderEvent = { at: order.date, kind: 'created', text: `تم إنشاء الطلب من ${orderSourceText(order)}` };
  return [created, ...(order.history ?? [])].reverse();
}
