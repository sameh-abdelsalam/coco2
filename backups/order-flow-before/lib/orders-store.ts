import { createCollection } from '@/lib/collection'
import { INITIAL_ORDERS_DATA } from '@/lib/orders-data'
import type { FullOrder } from '@/types'

/** All orders for this session (sample data plus orders created or edited here). */
export const ordersStore = createCollection<FullOrder>(INITIAL_ORDERS_DATA)
