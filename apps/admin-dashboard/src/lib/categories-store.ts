import { createCollection, useCollection } from '@/lib/collection'
import { productsStore } from '@/lib/products-store'
import { isApiMode } from '@/lib/api/client'
import { deleteRecords, loadRecords, saveRecord } from '@/lib/api/records'

export type CategoryStatus = 'published' | 'hidden'

export interface Category {
  id: string
  /** Its number in the unified numbering (CU-1001, PR-1001, ...), given by the API. */
  number?: string
  name: string
  /** Code used in the store link, for example men-clothing. */
  slug: string
  description?: string
  image?: string
  status: CategoryStatus
}

const c = (id: string, name: string, slug: string): Category => ({ id, name, slug, status: 'published' })

const INITIAL_CATEGORIES: Category[] = [
  c('c1', 'ملابس رجالي', 'men-clothing'),
  c('c2', 'ملابس حريمي', 'women-clothing'),
  c('c3', 'ملابس أطفال', 'kids-clothing'),
  c('c4', 'أحذية', 'shoes'),
  c('c5', 'إكسسوارات', 'accessories'),
  c('c6', 'عطور', 'perfumes'),
  c('c7', 'حقائب', 'bags'),
]

/** Categories are the single source for the category lists on every page. */
export const categoriesStore = createCollection<Category>(INITIAL_CATEGORIES)

/** Products whose category was deleted are moved here. */
export const UNCATEGORIZED = 'بدون تصنيف'

export const useCategories = () => useCollection(categoriesStore)[0]

/** Categories on the API (`/admin/categories`). */
export const remoteCategories = { store: categoriesStore, path: '/categories' }

/** Reloads products after a category change on the API, where the server moved them. */
const reloadProducts = async () => {
  if (isApiMode) await loadRecords({ store: productsStore, path: '/products' }).catch(() => undefined)
}

/** Saves a new category; returns the error message, or undefined when saved. */
export const addCategory = (data: Omit<Category, 'id'>) =>
  saveRecord(remoteCategories, undefined, data, () => categoriesStore.add({ id: `c_${Date.now()}`, ...data }))

/** Renames a category and moves its products to the new name. */
export const renameCategory = async (id: string, patch: Partial<Category>) => {
  const before = categoriesStore.get(id)
  const error = await saveRecord(remoteCategories, id, { ...before, ...patch }, () => {
    categoriesStore.update(id, patch)
    if (before && patch.name && patch.name !== before.name) {
      productsStore.set((prev) => prev.map((p) => (p.category === before.name ? { ...p, category: patch.name! } : p)))
    }
  })
  if (!error) await reloadProducts()
  return error
}

/** Deletes categories; their products become uncategorized. */
export const deleteCategories = async (ids: string[]) => {
  const names = new Set(ids.map((id) => categoriesStore.get(id)?.name).filter(Boolean))
  const error = await deleteRecords(remoteCategories, ids, () => {
    categoriesStore.remove(ids)
    productsStore.set((prev) => prev.map((p) => (names.has(p.category) ? { ...p, category: UNCATEGORIZED } : p)))
  })
  await reloadProducts()
  return error
}

/** Adds a category by name if it does not exist yet (used when a product gets a new category). */
export const ensureCategory = async (name: string) => {
  const trimmed = name.trim()
  if (!trimmed || categoriesStore.getAll().some((x) => x.name === trimmed)) return undefined
  return addCategory({ name: trimmed, slug: slugify(trimmed), status: 'published' })
}

/** Builds a link code; Arabic names fall back to a short generated code. */
export const slugify = (name: string) => {
  const latin = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return latin || `category-${Math.random().toString(36).slice(2, 7)}`
}
