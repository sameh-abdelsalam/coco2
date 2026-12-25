// Loads the store's settings, categories and published products once at start-up, so every page
// reads them synchronously. The app renders only after loadStoreData() resolves; a big catalog is
// then completed behind the open page.

import { useSyncExternalStore } from 'react';
import { coco, CocoError } from './client';
import { follow } from './live';
import type { ApiCategory, ApiProduct, ApiProductPage, ApiStoreConfig } from './types';

let config: ApiStoreConfig | null = null;
let categories: ApiCategory[] = [];
let products: ApiProduct[] = [];

const PAGE_SIZE = 100;

// The first page tells how many there are; the other pages are read four at a time, so a big
// catalog (10,000 products = 100 pages) never fires a hundred requests at a phone at once.
const page = (n: number) => coco.get<ApiProductPage>(`/products?limit=${PAGE_SIZE}&page=${n}`);
async function allProducts(first: ApiProductPage): Promise<ApiProduct[]> {
  const pages = Math.ceil(first.total / PAGE_SIZE);
  if (first.data.length < PAGE_SIZE || pages <= 1) return first.data;
  const rest: ApiProductPage[] = [];
  for (let start = 2; start <= pages; start += 4) {
    const batch = Array.from({ length: Math.min(4, pages - start + 1) }, (_, i) => page(start + i));
    rest.push(...(await Promise.all(batch)));
  }
  return [first.data, ...rest.map((r) => r.data)].flat();
}

/** Pages that list or search the whole catalog. */
const LISTS = /^\/(products|categories|category|search)(\/|$)/;

let latest = 0;

/**
 * Reads the store. `path` is the page being opened: a home, product, cart or landing page shows with
 * the first products (and its own product) and the rest arrive behind it, so a store of 10,000
 * products opens as fast as a small one. Without it, or on a page that lists products, all are read.
 */
export async function loadStoreData(path?: string): Promise<void> {
  const mine = ++latest;
  const [cfg, cats, first] = await Promise.all([coco.get<ApiStoreConfig>('/config'), coco.get<{ data: ApiCategory[] }>('/categories'), page(1)]);
  const partial = path !== undefined && !LISTS.test(path) && first.total > first.data.length;
  const list = partial ? await withOpenProduct(first.data, path) : await allProducts(first);
  if (mine !== latest) return; // a newer read has the store's data
  config = cfg;
  categories = cats.data;
  products = list;
  if (partial) void addTheRest(first, mine);
}

/** The product a visitor's link opens may be far down the catalog. */
async function withOpenProduct(list: ApiProduct[], path: string): Promise<ApiProduct[]> {
  const ref = /^\/product\/([^/]+)/.exec(path)?.[1];
  if (!ref) return list;
  try {
    const one = await coco.get<ApiProduct>(`/products/${ref}`);
    return list.some((p) => p.id === one.id) ? list : [...list, one];
  } catch (err) {
    if (err instanceof CocoError && err.status === 404) return list;
    throw err;
  }
}

const RETRY_MS = 15_000;

async function addTheRest(first: ApiProductPage, mine: number): Promise<void> {
  try {
    const all = await allProducts(first);
    if (mine !== latest) return;
    products = all;
    changed();
  } catch {
    setTimeout(() => mine === latest && void addTheRest(first, mine), RETRY_MS);
  }
}

let version = 0;
const listeners = new Set<() => void>();
const changed = () => {
  version++;
  listeners.forEach((l) => l());
};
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
      changed();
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
