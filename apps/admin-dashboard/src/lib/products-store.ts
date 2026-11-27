import { createCollection } from '@/lib/collection'
import { INITIAL_PRODUCTS, type Product } from '@/lib/products-data'
import { deleteRecords, saveRecord } from '@/lib/api/records'

/** All products for this session (sample data plus products created or edited here). */
export const productsStore = createCollection<Product>(INITIAL_PRODUCTS)

/** Products on the API (`/admin/products`). Stock changes made by orders come from the server. */
export const remoteProducts = { store: productsStore, path: '/products' }

/** Saves a new product or changes one; returns the error message, or undefined when saved. */
export const saveProduct = (existingId: string | undefined, product: Product) =>
  saveRecord(remoteProducts, existingId, product, () => {
    if (existingId) productsStore.update(existingId, product)
    else productsStore.add(product)
  })

export const deleteProducts = (ids: string[]) => deleteRecords(remoteProducts, ids, () => productsStore.remove(ids))
