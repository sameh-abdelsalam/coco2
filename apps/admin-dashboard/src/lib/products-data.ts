/**
 * Product types and helpers (stock, price range, codes), shared by the products page and the
 * create-order page. The products themselves come from the API (`productsStore`).
 */
import { settingsStore } from '@/lib/settings-store';

export interface ProductVariant {
  id: string;
  name: string;
  sku: string;
  price: number;
  stock: number;
  image?: string;
  /** Price before discount, shown struck through in the store. */
  compareAtPrice?: number;
  /** Purchase cost, for profit reports. Never shown to customers. */
  costPrice?: number;
  /** On an edit: the quantity was not touched, so the server keeps what is in stock now. */
  keepStock?: boolean;
}

export interface ProductFeature {
  icon: string;
  title: string;
  text: string;
}

/** Optional content shown on the product page in the store. */
export interface ProductStorePage {
  /** What Google shows for the product; empty uses the name and the short description. */
  seoTitle?: string;
  seoDescription?: string;
  subtitle?: string;
  shortDescription?: string;
  keywords?: string[];
  features?: ProductFeature[];
  reasons?: string[];
  faq?: { question: string; answer: string }[];
  shippingPolicy?: string;
  returnPolicy?: string;
}

export type ProductStatus = 'published' | 'draft';

export interface Product {
  id: string;
  /** Its number in the unified numbering (CU-1001, PR-1001, ...), given by the API. */
  number?: string;
  name: string;
  code: string;
  category: string;
  image?: string;
  variants: ProductVariant[];
  description?: string;
  images?: string[];
  status?: ProductStatus;
  /** False when the product is sold as one item without colors or sizes. */
  hasVariants?: boolean;
  storePage?: ProductStorePage;
  /** Weight in grams and size in centimeters, for shipping cost. */
  shipping?: { weight?: number; length?: number; width?: number; height?: number };
}

export const productStock = (p: Product) => p.variants.reduce((s, x) => s + x.stock, 0);

export const productPriceRange = (p: Product) => {
  const prices = p.variants.map((x) => x.price);
  // No variants would give Infinity / -Infinity on screen.
  if (!prices.length) return { min: 0, max: 0 };
  return { min: Math.min(...prices), max: Math.max(...prices) };
};

export type StockStatus = 'in_stock' | 'low_stock' | 'out_of_stock';

export const STOCK_STATUSES: { id: StockStatus; label: string }[] = [
  { id: 'in_stock', label: 'متوفر' },
  { id: 'low_stock', label: 'مخزون منخفض' },
  { id: 'out_of_stock', label: 'نفد المخزون' },
];

/** Low is the store's own alert limit (`orderFlow.lowStockAt`), so the list and the bell say the same. */
export const stockStatusOf = (stock: number): StockStatus =>
  stock <= 0 ? 'out_of_stock' : stock <= (settingsStore.get('default')?.orderFlow.lowStockAt ?? 3) ? 'low_stock' : 'in_stock';

export const STOCK_TEXT_COLOR: Record<StockStatus, string> = {
  in_stock: 'text-[var(--c-text)]',
  low_stock: 'text-amber-600',
  out_of_stock: 'text-rose-600',
};

/** Generates a product code such as PRD-7K2QX. */
export const generateProductCode = () => 'PRD-' + Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
