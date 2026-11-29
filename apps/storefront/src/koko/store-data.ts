// Loads the store's settings, categories and published products once at start-up, so every page
// reads them synchronously. The app renders only after loadStoreData() resolves.

import { koko } from './client';
import type { ApiCategory, ApiProduct, ApiProductPage, ApiStoreConfig } from './types';

let config: ApiStoreConfig | null = null;
let categories: ApiCategory[] = [];
let products: ApiProduct[] = [];

const PAGE_SIZE = 100;

// The first page tells how many there are; the other pages are read at once, side by side, so a big
// catalog costs one more round trip instead of one per page.
async function loadAllProducts(): Promise<ApiProduct[]> {
  const page = (n: number) => koko.get<ApiProductPage>(`/products?limit=${PAGE_SIZE}&page=${n}`);
  const first = await page(1);
  const pages = Math.ceil(first.total / PAGE_SIZE);
  if (first.data.length < PAGE_SIZE || pages <= 1) return first.data;
  const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, i) => page(i + 2)));
  return [first.data, ...rest.map((r) => r.data)].flat();
}

export async function loadStoreData(): Promise<void> {
  const [cfg, cats, prods] = await Promise.all([
    koko.get<ApiStoreConfig>('/config'),
    koko.get<{ data: ApiCategory[] }>('/categories'),
    loadAllProducts(),
  ]);
  config = cfg;
  categories = cats.data;
  products = prods;
}

export const storeConfig = () => config;
export const apiCategories = () => categories;
export const apiProducts = () => products;
