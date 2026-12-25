// Published categories from the coco catalog, with the real count of their products.

import { countProducts } from '../utils/count-products';
import { apiCategories } from '../coco/store-data';
import { getLiveWebsiteProducts } from './productService';

export interface WebsiteCategory {
  id: string;
  name: string;
  /** Short label shown above the name (the category name; coco has no second name). */
  tag: string;
  itemsCount: string;
  image: string;
  description: string;
  slug: string;
}

let mapped: WebsiteCategory[] | null = null;
let mappedFrom: unknown = null;

export function getLiveWebsiteCategories(): WebsiteCategory[] {
  const source = apiCategories();
  const products = getLiveWebsiteProducts();
  if (mapped === null || mappedFrom !== source) {
    // Only categories with products reach the store (owner's review G-12: an empty category
    // shown to customers, and three different counts for one category).
    mapped = source
      .filter((c) => products.some((p) => p.category === c.name))
      .map((c) => {
        const count = products.filter((p) => p.category === c.name).length;
        return {
          id: c.id,
          name: c.name,
          tag: c.name,
          itemsCount: countProducts(count),
          image: c.image || products.find((p) => p.category === c.name)?.images[0] || '',
          description: c.description || '',
          slug: c.slug || c.id,
        };
      });
    mappedFrom = source;
  }
  return mapped;
}

/** The id of the page that lists every product (the store search opens it). */
export const ALL_PRODUCTS = 'all';

export function getWebsiteCategoryById(id: string): WebsiteCategory | undefined {
  if (id === ALL_PRODUCTS) {
    const n = getLiveWebsiteProducts().length;
    return { id: ALL_PRODUCTS, name: 'كل المنتجات', tag: 'كل المنتجات', itemsCount: countProducts(n), image: '', description: '', slug: ALL_PRODUCTS };
  }
  const key = id.toLowerCase();
  return getLiveWebsiteCategories().find((c) => c.id === id || c.slug.toLowerCase() === key);
}

export function productsOfCategory(category: WebsiteCategory) {
  if (category.id === ALL_PRODUCTS) return getLiveWebsiteProducts();
  return getLiveWebsiteProducts().filter((p) => p.category === category.name);
}
