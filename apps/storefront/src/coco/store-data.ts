// Loads the store's settings, categories and published products once at start-up, so every page
// reads them synchronously. The app renders only after loadStoreData() resolves.

import { useSyncExternalStore } from 'react';
import { coco } from './client';
import { follow } from './live';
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
export const apiProducts = () => products;
