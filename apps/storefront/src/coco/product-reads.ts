// The products of a big catalog that were not read when the store opened: one product, or a list with
// its filters, page by page. What is known already shows at once, and a store read whole asks for nothing.

import { useEffect, useRef, useState } from 'react';
import { getLiveWebsiteProductById, getLiveWebsiteProducts, mapProduct, type WebsiteProduct } from '../services/productService';
import { searchText } from '../utils/search-text';
import { coco, CocoError } from './client';
import { allProductsRead, learnProducts, useApiProducts, useStoreVersion } from './store-data';
import type { ApiProduct, ApiProductPage } from './types';

/** Reads a product that is not known yet; false when the store has none such. */
export async function readProduct(ref: string): Promise<boolean> {
  if (!ref || getLiveWebsiteProductById(ref)) return true;
  if (allProductsRead()) return false;
  try {
    learnProducts([await coco.get<ApiProduct>(`/products/${encodeURIComponent(ref)}`)]);
    return true;
  } catch (err) {
    if (err instanceof CocoError && err.status === 404) return false;
    throw err;
  }
}

/** One product by id or number: undefined while it is read, null when there is none. */
export function useProduct(ref: string): WebsiteProduct | null | undefined {
  const version = useStoreVersion();
  useApiProducts();
  const known = getLiveWebsiteProductById(ref);
  const last = useRef<{ ref: string; product: WebsiteProduct }>(undefined);
  if (known) last.current = { ref, product: known };
  const [missing, setMissing] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (known) return;
    let alive = true;
    let again: ReturnType<typeof setTimeout> | undefined;
    readProduct(ref).then(
      (found) => alive && setMissing(found ? '' : ref),
      () => alive && (again = setTimeout(() => setAttempt((n) => n + 1), 5_000)),
    );
    return () => {
      alive = false;
      clearTimeout(again);
    };
  }, [ref, version, attempt]); // eslint-disable-line react-hooks/exhaustive-deps
  if (known) return known;
  if (!ref || allProductsRead() || missing === ref) return null;
  return last.current?.ref === ref ? last.current.product : undefined; // the store was read again: the open page stays meanwhile
}

export interface ListQuery {
  /** The category's name; every product without it. */
  category?: string;
  search?: string;
  minPrice?: number;
  maxPrice?: number;
  sort?: 'newest' | 'price_asc' | 'price_desc';
}

/** The same list the server makes (storefront/catalog.go listProducts), from the products known here. */
export function filterProducts(list: WebsiteProduct[], q: ListQuery): WebsiteProduct[] {
  const words = searchText(q.search ?? '')
    .split(/\s+/)
    .filter(Boolean);
  const found = list.filter((p) => {
    if (q.category !== undefined && p.category !== q.category) return false;
    if (p.priceValue < (q.minPrice ?? 0) || p.priceValue > (q.maxPrice ?? Infinity)) return false;
    if (!words.length) return true;
    const text = searchText([p.title, p.category, p.number, p.shortDescription, p.fullDescription, ...p.variants.flatMap((v) => [v.main, v.sub])].join(' '));
    return words.every((w) => text.includes(w));
  });
  if (q.sort === 'price_asc') found.sort((a, b) => a.priceValue - b.priceValue);
  if (q.sort === 'price_desc') found.sort((a, b) => b.priceValue - a.priceValue);
  return found;
}

const address = (q: ListQuery, limit: number, page: number) => {
  const params = new URLSearchParams({ limit: String(limit), page: String(page) });
  if (q.category !== undefined) params.set('category', q.category);
  if (q.search?.trim()) params.set('q', q.search.trim());
  if (q.minPrice) params.set('minPrice', String(q.minPrice));
  if (q.maxPrice) params.set('maxPrice', String(q.maxPrice));
  if (q.sort && q.sort !== 'newest') params.set('sort', q.sort);
  return `/products?${params}`;
};

interface ListRead {
  key: string;
  version: number;
  pages: number;
  items: ApiProduct[];
  total: number;
}

/** A list of products, `limit` more with each page. total is undefined until the server counts it. */
export function useProductList(query: ListQuery, limit: number, pages = 1): { items: WebsiteProduct[]; total: number | undefined; loading: boolean } {
  const version = useStoreVersion();
  const whole = allProductsRead();
  const key = address(query, limit, 1);
  const [read, setRead] = useState<ListRead>();
  const [attempt, setAttempt] = useState(0);
  const mine = read?.key === key ? read : undefined;
  useEffect(() => {
    if (whole) return;
    let alive = true;
    const load = async () => {
      let now: ListRead = mine?.version === version ? mine : { key, version, pages: 0, items: [], total: 0 };
      while (now.pages < pages) {
        const next = await coco.get<ApiProductPage>(address(query, limit, now.pages + 1));
        if (!alive) return;
        const have = new Set(now.items.map((p) => p.id)); // a product added meanwhile moves the pages by one
        now = { ...now, pages: now.pages + 1, items: [...now.items, ...next.data.filter((p) => !have.has(p.id))], total: next.total };
        learnProducts(next.data);
      }
      setRead(now);
    };
    let again: ReturnType<typeof setTimeout> | undefined;
    // Typing asks once it rests.
    const start = setTimeout(() => load().catch(() => alive && (again = setTimeout(() => setAttempt((n) => n + 1), 5_000))), query.search ? 300 : 0);
    return () => {
      alive = false;
      clearTimeout(start);
      clearTimeout(again);
    };
  }, [whole, key, pages, version, attempt]); // eslint-disable-line react-hooks/exhaustive-deps
  if (whole) {
    const all = filterProducts(getLiveWebsiteProducts(), query);
    return { items: all.slice(0, limit * pages), total: all.length, loading: false };
  }
  if (!mine) return { items: filterProducts(getLiveWebsiteProducts(), query).slice(0, limit), total: undefined, loading: true };
  return { items: mine.items.map(mapProduct), total: mine.total, loading: mine.pages < pages };
}
