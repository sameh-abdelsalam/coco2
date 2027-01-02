// Published categories from the coco catalog, with the real count of their products.

import { countProducts } from '../utils/count-products';
import { apiCategories, productsTotal } from '../coco/store-data';
import { mapProduct, type WebsiteProduct } from './productService';

export interface WebsiteCategory {
  id: string;
  name: string;
  /** Short label shown above the name (the category name; coco has no second name). */
  tag: string;
  itemsCount: string;
  image: string;
  description: string;
  slug: string;
  /** Its newest four products. */
  newest: WebsiteProduct[];
}

let mapped: WebsiteCategory[] | null = null;
let mappedFrom: unknown = null;

export function getLiveWebsiteCategories(): WebsiteCategory[] {
  const source = apiCategories();
  if (mapped === null || mappedFrom !== source) {
    // Only categories with products reach the store (owner's review G-12: an empty category
    // shown to customers, and three different counts for one category).
    mapped = source
      .filter((c) => c.count > 0)
      .map((c) => {
        const newest = (c.products ?? []).map(mapProduct);
        return {
          id: c.id,
          name: c.name,
          tag: c.name,
          itemsCount: countProducts(c.count),
          image: c.image || newest[0]?.images[0] || '',
          description: c.description || '',
          slug: c.slug || c.id,
          newest,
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
    return { id: ALL_PRODUCTS, name: 'كل المنتجات', tag: 'كل المنتجات', itemsCount: countProducts(productsTotal()), image: '', description: '', slug: ALL_PRODUCTS, newest: [] };
  }
  const key = id.toLowerCase();
  return getLiveWebsiteCategories().find((c) => c.id === id || c.slug.toLowerCase() === key);
}
