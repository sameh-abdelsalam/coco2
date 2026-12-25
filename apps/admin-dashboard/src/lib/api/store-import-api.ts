import { api, ApiError } from '@/lib/api/client';

/** A product of the merchant's previous store, as the server read it (services/api internal/storeimport). */
export interface RemoteProduct {
  name: string;
  link: string;
  code?: string;
  category?: string;
  description?: string;
  pictures: string[];
  /** Currency of its prices; empty when the website does not say. */
  currency?: string;
  seoTitle?: string;
  seoDescription?: string;
  keywords?: string[];
  /** Grams. */
  weight?: number;
  variants: { name?: string; code?: string; price: number; compareAt?: number; stock: number | null; picture?: string }[];
}

interface Answer {
  platform: string;
  label: string;
  url: string;
  currency: string;
  products: RemoteProduct[];
  todo: string[];
  /** Products of this part that are there but could not be read now. */
  missed: number;
}

export interface RemoteStore {
  label: string;
  currency: string;
  products: RemoteProduct[];
  /** Parts of the website that could not be read, so some products may be missing. */
  missed: number;
}

/** The most products moved in one time; the server lists no more. */
const MAX_PRODUCTS = 5000;

const ask = (body: { url: string; platform?: string; task?: string }, signal: AbortSignal) =>
  api<{ data: Answer }>('POST', '/admin/store-import', body, { readOnly: true, signal }).then((r) => r.data);

/** Asks once more after a passing failure (the network, or a slow page of the old website). */
async function askTwice(body: { url: string; platform: string; task: string }, signal: AbortSignal) {
  try {
    return await ask(body, signal);
  } catch (e) {
    if (signal.aborted || (e instanceof ApiError && (e.code === 'store_blocked' || e.code === 'rate_limited'))) throw e;
    return await ask(body, signal);
  }
}

/**
 * Reads every product of a store from its address, part after part. When the website stops
 * answering half way, what was read is kept and `missed` says that some is not there.
 */
export async function readStore(url: string, onProgress: (found: number, left: number) => void, signal: AbortSignal): Promise<RemoteStore> {
  const first = await ask({ url }, signal);
  const products = new Map<string, RemoteProduct>();
  const add = (list: RemoteProduct[]) => {
    const before = products.size;
    for (const p of list) if (products.size < MAX_PRODUCTS && !products.has(p.link || p.name)) products.set(p.link || p.name, p);
    return products.size > before;
  };
  add(first.products);
  const todo = [...first.todo];
  let missed = first.missed;
  while (todo.length && products.size < MAX_PRODUCTS) {
    onProgress(products.size, todo.length);
    const task = todo.shift() as string;
    try {
      const next = await askTwice({ url: first.url, platform: first.platform, task }, signal);
      missed += next.missed;
      // A website that answers every page number with the same page would never end.
      if (add(next.products) || !next.products.length) todo.push(...next.todo);
    } catch (e) {
      if (signal.aborted) throw e;
      missed++;
      if (e instanceof ApiError && (e.code === 'store_blocked' || e.code === 'rate_limited')) {
        missed += todo.length;
        break;
      }
    }
  }
  return { label: first.label, currency: first.currency, products: [...products.values()], missed };
}
