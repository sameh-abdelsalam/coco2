// Loads the store's settings, categories and newest products once at start-up, so every page
// reads them synchronously; the rest of a big catalog is read as it is opened (product-reads.ts). The app renders only after loadStoreData() resolves.

import { useSyncExternalStore } from 'react';
import { coco } from './client';
import { follow } from './live';
import type { ApiCategory, ApiProduct, ApiProductPage, ApiStoreConfig } from './types';

let config: ApiStoreConfig | null = null;
let categories: ApiCategory[] = [];
let products: ApiProduct[] = [];

let total = 0;

/** A store up to this many products is read whole when it opens; a bigger one asks the server for the rest as it is opened. */
const PAGE_SIZE = 100;
// index.html reads these two early, with the same addresses.
export const PRODUCTS_READ = `/products?limit=${PAGE_SIZE}&page=1`;
export const CATEGORIES_READ = '/categories?products=4'; // the home shows the newest four of each

export async function loadStoreData(): Promise<void> {
  const [cfg, cats, prods] = await Promise.all([coco.get<ApiStoreConfig>('/config'), coco.get<{ data: ApiCategory[] }>(CATEGORIES_READ), coco.get<ApiProductPage>(PRODUCTS_READ)]);
  config = cfg;
  categories = cats.data;
  total = prods.total;
  products = prods.data;
  learnProducts(categories.flatMap((c) => c.products ?? []));
}

const learners = new Set<() => void>();
const onLearn = (l: () => void) => {
  learners.add(l);
  return () => learners.delete(l);
};

/** Keeps products read after the first page, so their pages open at once. */
export function learnProducts(list: ApiProduct[]) {
  const have = new Set(products.map((p) => p.id));
  const fresh = list.filter((p) => !have.has(p.id));
  if (!fresh.length) return;
  products = [...products, ...fresh];
  learners.forEach((l) => l());
}

let version = 0;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Grows whenever the store's data was read again: a component that uses it shows the new data. */
export const useStoreVersion = () => useSyncExternalStore(subscribe, () => version);

/** The server may answer from a copy this old (keepMin, storefront/cache.go): read after it. */
const COPY_MS = 2_000;
/** Visitors read again spread over this time, so one change does not bring them all at once. */
const SPREAD_MS = 1_500;
/** A merchant saving many products in a row: each visitor reads at most this often. */
const GATHER_MS = 15_000;

/** Follows the merchant's changes: the open page shows them by itself. onRead runs after each read. */
export function followStoreData(onRead: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last = -Infinity;
  const read = async () => {
    timer = undefined; // a change that arrives while this reads is read after it
    last = Date.now();
    try {
      await loadStoreData();
      version++;
      listeners.forEach((l) => l());
      onRead();
    } catch {
      // The page keeps what it shows; the next change or look reads again.
    }
  };
  const stop = follow('', () => (timer ??= setTimeout(read, Math.max(COPY_MS + Math.random() * SPREAD_MS, last + GATHER_MS - Date.now()))), 120_000);
  return () => {
    stop();
    clearTimeout(timer);
  };
}

export const storeConfig = () => config;
export const apiCategories = () => categories;
/** The products read so far, the newest first page before the others: all of them only when allProductsRead. */
export const apiProducts = () => products;
export const useApiProducts = () => useSyncExternalStore(onLearn, apiProducts);
export const productsTotal = () => total;
export const allProductsRead = () => total <= PAGE_SIZE;
