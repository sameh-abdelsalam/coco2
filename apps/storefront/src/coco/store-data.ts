// Loads the store's settings, categories and published products once at start-up, so every page
// reads them synchronously. The app renders only after loadStoreData() resolves.

import { coco } from './client';
import type { ApiCategory, ApiProduct, ApiProductPage, ApiStoreConfig } from './types';

let config: ApiStoreConfig | null = null;
let categories: ApiCategory[] = [];
let products: ApiProduct[] = [];

const PAGE_SIZE = 100;

// The first page tells how many there are; the other pages are read four at a time, so a big
// catalog (10,000 products = 100 pages) never fires a hundred requests at a phone at once.
async function loadAllProducts(): Promise<ApiProduct[]> {
  const page = (n: number) => coco.get<ApiProductPage>(`/products?limit=${PAGE_SIZE}&page=${n}`);
  const first = await page(1);
  const pages = Math.ceil(first.total / PAGE_SIZE);
  if (first.data.length < PAGE_SIZE || pages <= 1) return first.data;
  const rest: ApiProductPage[] = [];
  for (let start = 2; start <= pages; start += 4) {
    const batch = Array.from({ length: Math.min(4, pages - start + 1) }, (_, i) => page(start + i));
    rest.push(...(await Promise.all(batch)));
  }
  return [first.data, ...rest.map((r) => r.data)].flat();
}

export async function loadStoreData(): Promise<void> {
  const [cfg, cats, prods] = await Promise.all([coco.get<ApiStoreConfig>('/config'), coco.get<{ data: ApiCategory[] }>('/categories'), loadAllProducts()]);
  config = cfg;
  categories = cats.data;
  products = prods;
}

export const storeConfig = () => config;
export const apiCategories = () => categories;
export const apiProducts = () => products;
