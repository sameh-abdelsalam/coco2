// Products as the store's pages show them, mapped from the coco catalog (store-data.ts).
// Only real data: no ratings, no invented colors, sizes or old prices.

import { apiProducts, storeConfig } from '../coco/store-data';
import { formatEGP } from '../coco/money';
import type { ApiProduct, ApiVariant, Availability } from '../coco/types';

export interface ProductVariant {
  id: string;
  /** First part of the coco variant name ("main / sub"). */
  main: string;
  /** Second part, empty when the variant has no sub variant. */
  sub: string;
  price: number;
  compareAtPrice?: number;
  image?: string;
  availability: Availability;
}

export interface WebsiteProduct {
  id: string;
  number: string;
  title: string;
  subtitle?: string;
  category: string;
  /** Lowest price, shown as "1,450 ج.م". */
  price: string;
  priceValue: number;
  /** Compare-at price of the cheapest variant, only when it is higher. */
  oldPrice?: string;
  /** Saving in percent, for example "20%". */
  discount?: string;
  images: string[];
  shortDescription: string;
  fullDescription: string;
  hasVariants: boolean;
  variants: ProductVariant[];
  available: boolean;
  benefits: { icon: string; title: string; desc: string }[];
  whyProduct: { title: string; desc: string }[];
  faqs: { question: string; answer: string }[];
  shippingPolicy: string;
  returnPolicy: string;
}

function mapVariant(v: ApiVariant): ProductVariant {
  const [main, ...rest] = v.name.split(' / ');
  return {
    id: v.id,
    main: main.trim(),
    sub: rest.join(' / ').trim(),
    price: v.price,
    compareAtPrice: v.compareAtPrice,
    image: v.image,
    availability: v.availability,
  };
}

/** Price, old price and saving of one variant (or the cheapest one). */
export function priceLabels(price: number, compareAtPrice?: number) {
  const hasOld = compareAtPrice !== undefined && compareAtPrice > price;
  return {
    price: formatEGP(price),
    oldPrice: hasOld ? formatEGP(compareAtPrice!) : undefined,
    // A saving that rounds to 0% is no badge at all, never «وفر 0%».
    discount: hasOld && Math.round(((compareAtPrice! - price) / compareAtPrice!) * 100) > 0 ? `${Math.round(((compareAtPrice! - price) / compareAtPrice!) * 100)}%` : undefined,
  };
}

export function mapProduct(p: ApiProduct): WebsiteProduct {
  const variants = p.variants.map(mapVariant);
  // The variant priceFrom comes from: the cheapest that can be bought (any, when all are sold out).
  const open = variants.filter(isBuyable);
  const cheapest = (open.length ? open : variants).reduce<ProductVariant | undefined>((best, v) => (!best || v.price < best.price ? v : best), undefined);
  const images = Array.from(new Set([p.image, ...p.images].filter((img): img is string => Boolean(img))));
  const page = p.storePage || {};
  const store = storeConfig()?.store;
  return {
    id: p.id,
    number: p.number,
    title: p.name,
    subtitle: page.subtitle,
    category: p.category,
    priceValue: p.priceFrom,
    ...priceLabels(p.priceFrom, cheapest?.compareAtPrice),
    images,
    shortDescription: page.shortDescription || '',
    fullDescription: p.description || '',
    hasVariants: p.hasVariants,
    variants,
    available: p.available,
    benefits: (page.features || []).map((f) => ({ icon: f.icon, title: f.title, desc: f.text })),
    whyProduct: (page.reasons || []).map((r) => ({ title: r, desc: '' })),
    faqs: page.faq || [],
    shippingPolicy: page.shippingPolicy || store?.shippingPolicy || '',
    returnPolicy: page.returnPolicy || store?.returnPolicy || '',
  };
}

let mapped: WebsiteProduct[] | null = null;
let mappedFrom: ApiProduct[] | null = null;

/** Published products, newest first (as the API returns them). */
export function getLiveWebsiteProducts(): WebsiteProduct[] {
  const source = apiProducts();
  if (mapped === null || mappedFrom !== source) {
    mapped = source.map(mapProduct);
    mappedFrom = source;
  }
  return mapped;
}

/** A product by id or by its PR number. */
export function getLiveWebsiteProductById(id: string): WebsiteProduct | undefined {
  if (!id) return undefined;
  return getLiveWebsiteProducts().find((p) => p.id === id || p.number === id);
}

/** Other products, from the same category first. */
export function getRelatedProducts(product: WebsiteProduct, limit: number): WebsiteProduct[] {
  const others = getLiveWebsiteProducts().filter((p) => p.id !== product.id);
  const same = others.filter((p) => p.category === product.category);
  const rest = others.filter((p) => p.category !== product.category);
  return [...same, ...rest].slice(0, limit);
}

/** Main variant names in their saved order. */
export function mainOptions(product: WebsiteProduct): string[] {
  return Array.from(new Set(product.variants.map((v) => v.main)));
}

/** Sub variant names of one main variant (empty when it has none). */
export function subOptions(product: WebsiteProduct, main: string): string[] {
  return Array.from(new Set(product.variants.filter((v) => v.main === main && v.sub !== '').map((v) => v.sub)));
}

export function findVariant(product: WebsiteProduct, main: string, sub: string): ProductVariant | undefined {
  return product.variants.find((v) => v.main === main && v.sub === sub);
}

/** The variant a quick "add to cart" button may use: only when the product has a single choice. */
export function singleVariant(product: WebsiteProduct): ProductVariant | undefined {
  return product.variants.length === 1 ? product.variants[0] : undefined;
}

export const isBuyable = (v: ProductVariant | undefined) => v !== undefined && v.availability !== 'sold_out';

/** Something of the product can be bought now. */
export const inStock = (p: WebsiteProduct) => p.available && p.variants.some(isBuyable);
