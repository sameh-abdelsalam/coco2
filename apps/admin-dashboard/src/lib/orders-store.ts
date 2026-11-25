import { createCollection } from '@/lib/collection'
import { INITIAL_ORDERS_DATA } from '@/lib/orders-data'
import { withDerived } from '@/lib/order-flow/derive'
import type { FullOrder } from '@/types'

/** All orders for this session (sample data plus orders created or edited here). Labels and payment status are derived. */
export const ordersStore = createCollection<FullOrder>(INITIAL_ORDERS_DATA.map(withDerived))
