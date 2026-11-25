import { createCollection } from '@/lib/collection'
import { SAMPLE_CUSTOMERS } from '@/lib/orders-data'
import { normalizePhone } from '@/lib/order-catalog'
import type { FullOrder } from '@/types'

export interface Customer {
  id: string
  name: string
  phone: string
  altPhone?: string
  hasWhatsApp: boolean
  governorate: string
  address: string
  /** Delivery history across all stores: delivered, refused, cancelled or still open. */
  deliveredOrders: number
  refusedOrders: number
  /** Orders the customer sent back after delivery (returns and exchanges). */
  returnedOrders?: number
  openOrders: number
  notes?: string
}

/** Delivery rate in percent; a customer without history counts as 100%. */
export const deliveryRateOf = (c: Customer) => {
  const done = c.deliveredOrders + c.refusedOrders
  return done ? Math.round((c.deliveredOrders / done) * 100) : 100
}

/** Sample customers; their delivery record starts from the history and changes with their orders. */
const fromSamples: Customer[] = SAMPLE_CUSTOMERS.map((c, i) => ({
  id: `cu_${i + 1}`,
  name: c.name,
  phone: c.phone,
  altPhone: c.altPhone,
  hasWhatsApp: c.hasWhatsApp,
  governorate: c.governorate,
  address: c.address,
  deliveredOrders: c.delivered,
  refusedOrders: c.refused,
  openOrders: 0,
}))

/** All customers for this session. Replace with API data when the backend is connected. */
export const customersStore = createCollection<Customer>(fromSamples)

/** The store's orders that belong to a customer (matched by mobile number). */
export const ordersOfCustomer = (c: Customer, orders: FullOrder[]) => {
  const phone = normalizePhone(c.phone)
  return orders.filter((o) => normalizePhone(o.customerPhone) === phone)
}

/** The saved customer with this mobile number, used to fill the create-order page. */
export const findKnownCustomer = (phone: string) => {
  const p = normalizePhone(phone)
  return p.length >= 11 ? customersStore.getAll().find((c) => normalizePhone(c.phone) === p) : undefined
}
