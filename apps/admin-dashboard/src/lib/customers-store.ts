import { createCollection } from '@/lib/collection'
import { deleteRecords, saveRecord } from '@/lib/api/records'
import { SAMPLE_CUSTOMERS } from '@/lib/orders-data'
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

/** Customers on the API (`/admin/customers`). */
export const remoteCustomers = { store: customersStore, path: '/customers' }

type CustomerInput = Omit<Customer, 'id' | 'deliveredOrders' | 'refusedOrders' | 'returnedOrders' | 'openOrders'>

/** Saves a new customer or changes one; returns the error message, or undefined when saved. */
export const saveCustomer = (existingId: string | undefined, data: CustomerInput) =>
  saveRecord(remoteCustomers, existingId, data, () => {
    if (existingId) customersStore.update(existingId, data)
    else customersStore.add({ id: `cu_${Date.now()}`, deliveredOrders: 0, refusedOrders: 0, openOrders: 0, ...data })
  })

export const deleteCustomers = (ids: string[]) => deleteRecords(remoteCustomers, ids, () => customersStore.remove(ids))
