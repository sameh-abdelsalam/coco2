import { createCollection } from '@/lib/collection'
import { deleteRecords, saveRecord } from '@/lib/api/records'
import { normalizePhone } from '@/lib/order-catalog'
import type { FullOrder } from '@/types'

export interface Customer {
  id: string
  /** Its number in the unified numbering (CU-1001, PR-1001, ...), given by the API. */
  number?: string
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
  /** Blocked by the merchant: the store refuses new orders from this customer (any of their numbers). */
  blocked?: boolean
  blockedReason?: string
}

/** Delivery rate in percent; a customer without history counts as 100%. */
export const deliveryRateOf = (c: Customer) => {
  const done = c.deliveredOrders + c.refusedOrders
  return done ? Math.round((c.deliveredOrders / done) * 100) : 100
}

/** The store's customers, loaded from the API after sign-in. */
export const customersStore = createCollection<Customer>([])

/** The store's orders that belong to a customer (matched by mobile number). */
export const ordersOfCustomer = (c: Customer, orders: FullOrder[]) => {
  const phone = normalizePhone(c.phone)
  return orders.filter((o) => normalizePhone(o.customerPhone) === phone)
}

/**
 * True when the store refuses this customer: blocked by hand, or refused at least
 * `autoBlockRefusals` orders (0 turns it off). Same rule as customers.IsBlocked on the API.
 */
export const isCustomerBlocked = (c: Pick<Customer, 'blocked' | 'refusedOrders'>, autoBlockRefusals: number) =>
  !!c.blocked || (autoBlockRefusals > 0 && c.refusedOrders >= autoBlockRefusals)

/** Why the customer is blocked, in one line for the dashboard. */
export const blockedText = (c: Pick<Customer, 'blocked' | 'blockedReason' | 'refusedOrders'>) =>
  c.blocked ? (c.blockedReason?.trim() ? `عميل محظور: ${c.blockedReason.trim()}` : 'عميل محظور') : `عميل محظور تلقائيًا بعد رفض ${c.refusedOrders} طلبات`

/** The saved customer with this mobile number, used to fill the create-order page. */
export const findKnownCustomer = (phone: string) => {
  const p = normalizePhone(phone)
  return p.length >= 11 ? customersStore.getAll().find((c) => normalizePhone(c.phone) === p) : undefined
}

/** Customers on the API (`/admin/customers`). */
export const remoteCustomers = { store: customersStore, path: '/customers' }

type CustomerInput = Omit<Customer, 'id' | 'deliveredOrders' | 'refusedOrders' | 'returnedOrders' | 'openOrders'>

/** Saves a new customer or changes one; returns the error message, or undefined when saved. */
export const saveCustomer = (existingId: string | undefined, data: CustomerInput) =>
  saveRecord(remoteCustomers, existingId, data)

export const deleteCustomers = (ids: string[]) => deleteRecords(remoteCustomers, ids)
