import { createCollection, useCollection } from '@/lib/collection';
import { productsStore } from '@/lib/products-store';
import { deleteRecords, loadRecords, saveRecord } from '@/lib/api/records';

export type CategoryStatus = 'published' | 'hidden';

export interface Category {
  id: string;
  /** Its number in the unified numbering (CU-1001, PR-1001, ...), given by the API. */
  number?: string;
  name: string;
  /** Code used in the store link, for example men-clothing. */
  slug: string;
  description?: string;
  image?: string;
  status: CategoryStatus;
}

/** Categories are the single source for the category lists on every page. */
export const categoriesStore = createCollection<Category>([]);

/** Products whose category was deleted are moved here. */
export const UNCATEGORIZED = 'بدون تصنيف';

export const useCategories = () => useCollection(categoriesStore)[0];

/** Categories on the API (`/admin/categories`). */
export const remoteCategories = { store: categoriesStore, path: '/categories' };

/** Reloads products after a category change on the API, where the server moved them. */
const reloadProducts = async () => {
  await loadRecords({ store: productsStore, path: '/products' }).catch(() => undefined);
};

/** Saves a new category; returns the error message, or undefined when saved. */
export const addCategory = (data: Omit<Category, 'id'>) => saveRecord(remoteCategories, undefined, data);

/** Renames a category and moves its products to the new name. */
export const renameCategory = async (id: string, patch: Partial<Category>) => {
  const before = categoriesStore.get(id);
  const error = await saveRecord(remoteCategories, id, { ...before, ...patch });
  if (!error) await reloadProducts();
  return error;
};

/** Deletes categories; their products become uncategorized. */
export const deleteCategories = async (ids: string[]) => {
  const error = await deleteRecords(remoteCategories, ids);
  await reloadProducts();
  return error;
};

/**
 * Adds a category by name if it does not exist yet (used when a product gets a new category).
 * `UNCATEGORIZED` is the server's name for "no category", never a category of its own.
 */
export const ensureCategory = async (name: string) => {
  const trimmed = name.trim();
  if (!trimmed || trimmed === UNCATEGORIZED || categoriesStore.getAll().some((x) => x.name === trimmed)) return undefined;
  return addCategory({ name: trimmed, slug: slugify(trimmed), status: 'published' });
};

/** Builds a link code; Arabic names fall back to a short generated code. */
export const slugify = (name: string) => {
  const latin = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return latin || `category-${Math.random().toString(36).slice(2, 7)}`;
};
