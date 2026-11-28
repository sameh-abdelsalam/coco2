import { createCollection } from '@/lib/collection'
import type { FullOrder } from '@/types'

/** The store's orders, loaded from the API after sign-in and kept current by the live stream. */
export const ordersStore = createCollection<FullOrder>([])
