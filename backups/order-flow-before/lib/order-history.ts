import { ordersStore } from '@/lib/orders-store'
import type { FullOrder, OrderEvent } from '@/types'

/** Fields whose change is written to the order's activity log, with how to describe it. */
const TRACKED: { key: keyof FullOrder; kind: OrderEvent['kind']; text: (o: FullOrder) => string }[] = [
  { key: 'paymentStatusLabel', kind: 'payment', text: (o) => `تغيّرت حالة الدفع إلى «${o.paymentStatusLabel}»` },
  { key: 'deliveryStatusLabel', kind: 'delivery', text: (o) => `تغيّرت حالة التوصيل إلى «${o.deliveryStatusLabel}»` },
  { key: 'carrierLabel', kind: 'carrier', text: (o) => `أُسندت الشحنة إلى «${o.carrierLabel}»` },
]

/**
 * The one way to change an order: applies the patch and appends a log line for every tracked
 * field that changed. Pass `note` to log a custom line instead (for example "تم تعديل الطلب").
 */
export function changeOrder(id: string, patch: Partial<FullOrder>, note?: { kind: OrderEvent['kind']; text: string }) {
  ordersStore.update(id, (order) => {
    const next = { ...order, ...patch }
    const at = new Date().toISOString()
    const events: OrderEvent[] = note
      ? [{ at, ...note }]
      : TRACKED.filter((t) => t.key in patch && patch[t.key] !== order[t.key]).map((t) => ({ at, kind: t.kind, text: t.text(next) }))
    return { ...next, history: [...(order.history ?? []), ...events] }
  })
}

/** Activity log of an order, newest first, starting with its creation. */
export function orderEvents(order: FullOrder): OrderEvent[] {
  const created: OrderEvent = { at: order.date, kind: 'created', text: `تم إنشاء الطلب من ${order.sourceLabel}` }
  return [created, ...(order.history ?? [])].reverse()
}
