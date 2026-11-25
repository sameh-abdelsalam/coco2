import { createCollection } from '@/lib/collection'
import { INITIAL_PRODUCTS, type Product } from '@/lib/products-data'

/** All products for this session (sample data plus products created or edited here). */
export const productsStore = createCollection<Product>(INITIAL_PRODUCTS)
