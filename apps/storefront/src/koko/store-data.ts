// Loads the store's settings, categories and published products once at start-up, so every page
// reads them synchronously. The app renders only after loadStoreData() resolves.

import { koko } from './client';
import type { ApiCategory, ApiProduct, ApiProductPage, ApiStoreConfig } from './types';

let config: ApiStoreConfig | null = null;
let categories: ApiCategory[] = [];
let products: ApiProduct[] = [];

const PAGE_SIZE = 100;

async function loadAllProducts(): Promise<ApiProduct[]> {
  const all: ApiProduct[] = [];
  for (let page = 1; ; page++) {
    const res = await koko.get<ApiProductPage>(`/products?limit=${PAGE_SIZE}&page=${page}`);
    all.push(...res.data);
    if (res.data.length < PAGE_SIZE || all.length >= res.total) return all;
  }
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
  if (cfg.store.name) document.title = cfg.store.name;
}

export const storeConfig = () => config;
export const apiCategories = () => categories;
export const apiProducts = () => products;
