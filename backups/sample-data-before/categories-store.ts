import { createCollection, useCollection } from '@/lib/collection'
import { productsStore } from '@/lib/products-store'

export type CategoryStatus = 'published' | 'hidden'

export interface Category {
  id: string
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

/** Renames a category and moves its products to the new name. */
export const renameCategory = (id: string, patch: Partial<Category>) => {
  const before = categoriesStore.get(id)
  categoriesStore.update(id, patch)
  if (before && patch.name && patch.name !== before.name) {
    productsStore.set((prev) => prev.map((p) => (p.category === before.name ? { ...p, category: patch.name! } : p)))
  }
}

/** Deletes categories; their products become uncategorized. */
export const deleteCategories = (ids: string[]) => {
  const names = new Set(ids.map((id) => categoriesStore.get(id)?.name).filter(Boolean))
  categoriesStore.remove(ids)
  productsStore.set((prev) => prev.map((p) => (names.has(p.category) ? { ...p, category: UNCATEGORIZED } : p)))
}

/** Adds a category by name if it does not exist yet (used when a product gets a new category). */
export const ensureCategory = (name: string) => {
  const trimmed = name.trim()
  if (!trimmed || categoriesStore.getAll().some((x) => x.name === trimmed)) return
  categoriesStore.add({ id: `c_${Date.now()}`, name: trimmed, slug: slugify(trimmed), status: 'published' })
}

/** Builds a link code; Arabic names fall back to a short generated code. */
export const slugify = (name: string) => {
  const latin = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return latin || `category-${Math.random().toString(36).slice(2, 7)}`
}
