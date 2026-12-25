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
  /** It has more options than can be moved. */
  cut?: boolean;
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
  /** The store has more products than the link can move. */
  cut: boolean;
}

export interface RemoteStore {
  label: string;
  currency: string;
  products: RemoteProduct[];
  /** Parts of the website that could not be read, so some products may be missing. */
  missed: number;
  /** The reading stopped at MAX_NEW: saving, then reading again, goes on from there. */
  more: boolean;
  /** The store has more products than the link can move (services/api internal/storeimport maxProducts). */
  cut: boolean;
}

/** The most new products moved in one time. */
export const MAX_NEW = 5000;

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
export async function readStore(url: string, had: (name: string) => boolean, onProgress: (found: number, left: number) => void, signal: AbortSignal): Promise<RemoteStore> {
  const first = await ask({ url }, signal);
  const products = new Map<string, RemoteProduct>();
  let fresh = 0;
  const add = (list: RemoteProduct[]) => {
    const before = products.size;
    for (const p of list) {
      if (products.has(p.link || p.name)) continue;
      products.set(p.link || p.name, p);
      if (!had(p.name)) fresh++;
    }
    return products.size > before;
  };
  add(first.products);
  const todo = [...first.todo];
  let missed = first.missed;
  let cut = first.cut;
  while (todo.length && fresh < MAX_NEW) {
    onProgress(products.size, todo.length);
    const task = todo.shift() as string;
    try {
      const next = await askTwice({ url: first.url, platform: first.platform, task }, signal);
      missed += next.missed;
      cut ||= next.cut;
      // A website that answers every page number with the same page would never end.
      if (add(next.products) || !next.products.length) todo.push(...next.todo);
    } catch (e) {
      if (signal.aborted) throw e;
      missed++;
      if (e instanceof ApiError && (e.code === 'store_blocked' || e.code === 'rate_limited')) {
        missed += todo.splice(0).length;
      }
    }
  }
  return { label: first.label, currency: first.currency, products: [...products.values()], missed, more: todo.length > 0, cut };
}
