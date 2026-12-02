import { createCollection } from '@/lib/collection';
import type { Product } from '@/lib/products-data';
import { deleteRecords, saveRecord } from '@/lib/api/records';

/** The store's products, loaded from the API after sign-in. */
export const productsStore = createCollection<Product>([]);

/** Products on the API (`/admin/products`). Stock changes made by orders come from the server. */
export const remoteProducts = { store: productsStore, path: '/products' };

/** Saves a new product or changes one; returns the error message, or undefined when saved. */
export const saveProduct = (existingId: string | undefined, product: Product) => saveRecord(remoteProducts, existingId, product);

export const deleteProducts = (ids: string[]) => deleteRecords(remoteProducts, ids);
