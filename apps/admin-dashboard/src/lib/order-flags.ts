import { blockedText, isCustomerBlocked, type Customer } from '@/lib/customers-store'
import { normalizePhone } from '@/lib/order-catalog'
import { parseOrderDate } from '@/lib/order-dates'
import type { FullOrder } from '@/types'

/**
 * Warnings shown under the customer of an order (owner, 2026-11-28): another order from the same
 * number placed within a day (a likely duplicate), and a blocked customer (any of their numbers).
 */
export interface OrderFlags {
  /** Numbers of the other orders from the same mobile within a day. */
  duplicateOf?: string[]
  /** Why the customer is blocked. */
  blocked?: string
}

const DAY_MS = 24 * 60 * 60 * 1000

/** Orders that do not count as duplicates: cancelled before shipping. */
const counts = (o: FullOrder) => o.deliveryStatus !== 'cancelled_before_ship'

/** The flags of every order that has one, by order id. */
export function orderFlags(orders: FullOrder[], customers: Customer[], autoBlockRefusals: number): Map<string, OrderFlags> {
  const out = new Map<string, OrderFlags>()
  const flag = (id: string, patch: OrderFlags) => out.set(id, { ...out.get(id), ...patch })

  const byPhone = new Map<string, { o: FullOrder; at: number }[]>()
  for (const o of orders) {
    if (!counts(o)) continue
    const at = parseOrderDate(o.date)?.getTime()
    if (at === undefined) continue
    const phone = normalizePhone(o.customerPhone)
    byPhone.set(phone, [...(byPhone.get(phone) ?? []), { o, at }])
  }
  for (const list of byPhone.values()) {
    if (list.length < 2) continue
    for (const a of list) {
      const others = list.filter((b) => b.o.id !== a.o.id && Math.abs(b.at - a.at) <= DAY_MS).map((b) => b.o.orderNumber)
      if (others.length) flag(a.o.id, { duplicateOf: others })
    }
  }

  const blocked = new Map<string, string>()
  for (const c of customers) {
    if (!isCustomerBlocked(c, autoBlockRefusals)) continue
    for (const phone of [c.phone, c.altPhone]) if (phone) blocked.set(normalizePhone(phone), blockedText(c))
  }
  if (blocked.size) {
    for (const o of orders) {
      const why = blocked.get(normalizePhone(o.customerPhone)) ?? (o.customerAltPhone ? blocked.get(normalizePhone(o.customerAltPhone)) : undefined)
      if (why) flag(o.id, { blocked: why })
    }
  }
  return out
}
