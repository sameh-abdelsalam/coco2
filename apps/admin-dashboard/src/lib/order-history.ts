import { ordersStore } from '@/lib/orders-store'
import { withDerived } from '@/lib/order-flow/derive'
import type { FullOrder, OrderEvent } from '@/types'
import { orderSourceText } from '@/lib/order-sources'

/** Fields whose change is written to the order's activity log, with how to describe it. */
const TRACKED: { key: keyof FullOrder; kind: OrderEvent['kind']; text: (o: FullOrder) => string }[] = [
  { key: 'paymentStatusLabel', kind: 'payment', text: (o) => `تغيّرت حالة الدفع إلى «${o.paymentStatusLabel}»` },
  { key: 'deliveryStatusLabel', kind: 'delivery', text: (o) => `تغيّرت حالة التوصيل إلى «${o.deliveryStatusLabel}»` },
  { key: 'carrierLabel', kind: 'carrier', text: (o) => `أُسندت الشحنة إلى «${o.carrierLabel}»` },
]

/**
 * The one way to change an order: applies the patch, recomputes the derived fields, and appends
 * `note` (when given) plus a log line for every tracked field that changed.
 * Status changes with rules go through src/lib/order-flow/engine.ts, which calls this.
 */
export function changeOrder(id: string, patch: Partial<FullOrder>, note?: { kind: OrderEvent['kind']; text: string }) {
  ordersStore.update(id, (order) => {
    const next = withDerived({ ...order, ...patch })
    const at = new Date().toISOString()
    // A note already describes the status or carrier change, so only the derived payment change is added.
    const tracked = TRACKED.filter((t) => next[t.key] !== order[t.key] && (!note || t.key === 'paymentStatusLabel')).map((t) => ({ at, kind: t.kind, text: t.text(next) }))
    const events: OrderEvent[] = [...(note ? [{ at, ...note }] : []), ...tracked]
    return { ...next, history: [...(order.history ?? []), ...events] }
  })
}

/** Activity log of an order, newest first, starting with its creation. */
export function orderEvents(order: FullOrder): OrderEvent[] {
  const created: OrderEvent = { at: order.date, kind: 'created', text: `تم إنشاء الطلب من ${orderSourceText(order)}` }
  return [created, ...(order.history ?? [])].reverse()
}
