import { createCollection } from '@/lib/collection'
import { deleteRecords, fetchRecordsPage, saveRecord, type RecordsPageAnswer } from '@/lib/api/records'
import { createSignal } from '@/lib/signal'
import { normalizePhone } from '@/lib/order-catalog'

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
  /** Totals of the customer's orders (same phone), read-only, counted by the server. */
  ordersCount?: number
  totalSpent?: number
  lastOrderDate?: string
}

/** Delivery rate in percent; a customer without history counts as 100%. */
export const deliveryRateOf = (c: Customer) => {
  const done = c.deliveredOrders + c.refusedOrders
  return done ? Math.round((c.deliveredOrders / done) * 100) : 100
}

/**
 * The customers the dashboard has read from the API: a cache, never the whole list (owner,
 * 2026-11-29). The customers page asks the server for its page (`fetchCustomersPage`), and other
 * screens look a customer up by phone (`findCustomerByPhone`).
 */
export const customersStore = createCollection<Customer>([])

/** Told when the server's customers may have changed, so an open customers list reads its page again. */
export const customersChanged = createSignal()

/**
 * True when the store refuses this customer: blocked by hand, or refused at least
 * `autoBlockRefusals` orders (0 turns it off). Same rule as customers.IsBlocked on the API.
 */
export const isCustomerBlocked = (c: Pick<Customer, 'blocked' | 'refusedOrders'>, autoBlockRefusals: number) =>
  !!c.blocked || (autoBlockRefusals > 0 && c.refusedOrders >= autoBlockRefusals)

/** Why the customer is blocked, in one line for the dashboard. */
export const blockedText = (c: Pick<Customer, 'blocked' | 'blockedReason' | 'refusedOrders'>) =>
  c.blocked ? (c.blockedReason?.trim() ? `عميل محظور: ${c.blockedReason.trim()}` : 'عميل محظور') : `عميل محظور تلقائيًا بعد رفض ${c.refusedOrders} طلبات`

/** The saved customer with this mobile number (main or extra), asked from the server. */
export async function findCustomerByPhone(phone: string): Promise<Customer | undefined> {
  const p = normalizePhone(phone)
  if (p.length < 11) return undefined
  const res = await fetchCustomersPage(`phone=${p}&limit=1`)
  return customersStore.get(res.ids[0] ?? '')
}

/** Customers on the API (`/admin/customers`). */
export const remoteCustomers = { store: customersStore, path: '/customers' }

type CustomerInput = Omit<Customer, 'id' | 'deliveredOrders' | 'refusedOrders' | 'returnedOrders' | 'openOrders'>

/** Saves a new customer or changes one; returns the error message, or undefined when saved. */
export const saveCustomer = async (existingId: string | undefined, data: CustomerInput) => {
  const error = await saveRecord(remoteCustomers, existingId, data)
  if (!error) customersChanged.emit()
  return error
}

export const deleteCustomers = async (ids: string[]) => {
  const error = await deleteRecords(remoteCustomers, ids)
  customersChanged.emit()
  return error
}

/** One page of the customers list (tabs, governorates for the filter). */
export type CustomersPage = Awaited<ReturnType<typeof fetchCustomersPage>>

/** Reads one page of customers (`query` from `customerListQuery`) into the cache. */
export const fetchCustomersPage = (query: string) =>
  fetchRecordsPage<Customer, RecordsPageAnswer<Customer> & { governorates: string[] }>(remoteCustomers, query)

/** Every customer, page by page, for reports that need them all (only while such a page is open). */
export async function fetchAllCustomers(): Promise<Customer[]> {
  const all: Customer[] = []
  for (let page = 1; ; page++) {
    const res = await fetchCustomersPage(`page=${page}&limit=200`)
    all.push(...res.data)
    if (all.length >= res.total || res.data.length === 0) return all
  }
}
