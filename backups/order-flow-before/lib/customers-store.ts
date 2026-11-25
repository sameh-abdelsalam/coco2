import { createCollection } from '@/lib/collection'
import { INITIAL_ORDERS_DATA } from '@/lib/orders-data'
import { KNOWN_CUSTOMERS, normalizePhone } from '@/lib/order-catalog'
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
  openOrders: number
  notes?: string
}

/** Delivery rate in percent; a customer without history counts as 100%. */
export const deliveryRateOf = (c: Customer) => {
  const done = c.deliveredOrders + c.refusedOrders
  return done ? Math.round((c.deliveredOrders / done) * 100) : 100
}

const fromOrders: Customer[] = INITIAL_ORDERS_DATA.map((o, i) => ({
  id: `cu_o${i + 1}`,
  name: o.customerName,
  phone: o.customerPhone,
  altPhone: o.customerAltPhone || undefined,
  hasWhatsApp: o.customerHasWhatsApp ?? true,
  governorate: o.customerGovernorate ?? o.customerCity,
  address: o.customerAddress ?? '',
  deliveredOrders: o.customerDeliveredOrders ?? 0,
  refusedOrders: o.customerRefusedOrders ?? 0,
  openOrders: o.customerOpenOrders ?? 0,
}))

const fromKnown: Customer[] = KNOWN_CUSTOMERS.map((k, i) => ({
  id: `cu_k${i + 1}`,
  name: k.name,
  phone: k.phone,
  hasWhatsApp: k.hasWhatsApp,
  governorate: k.governorate,
  address: k.address,
  deliveredOrders: 0,
  refusedOrders: 0,
  openOrders: 0,
}))

/** All customers for this session. Replace with API data when the backend is connected. */
export const customersStore = createCollection<Customer>([...fromOrders, ...fromKnown])

/** The store's orders that belong to a customer (matched by mobile number). */
export const ordersOfCustomer = (c: Customer, orders: FullOrder[]) => {
  const phone = normalizePhone(c.phone)
  return orders.filter((o) => normalizePhone(o.customerPhone) === phone)
}
