export interface CustomerReview {
  id: string;
  name: string;
  avatar: string;
  rating: number;
  date: string;
  comment: string;
  verified: boolean;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface ProductBenefit {
  icon: string;
  title: string;
  desc: string;
}

export interface WhyPoint {
  title: string;
  desc: string;
}

export interface Product {
  id: string;
  title: string;
  category: string;
  categoryIds?: string[];
  price: string;
  oldPrice?: string;
  discount?: string;
  rating: number;
  reviewsCount: number;
  images: string[];
  shortDescription: string;
  fullDescription: string;
  sku: string;
  availability: string;
  sizes: string[];
  colors: { name: string; hex: string }[];
  benefits: ProductBenefit[];
  whyProduct: WhyPoint[];
  reviews: CustomerReview[];
  faqs: FaqItem[];
  shippingPolicy?: string;
  returnPolicy?: string;
  rawSystemProduct?: any;
  variants?: any[];
  isOutOfStock?: boolean;
}

export const USER_IMAGE_GALLERY: string[] = [
  '/images/574577017_122175993854461388_4896917555204571284_n.jpg',
  '/images/574577462_122175993824461388_8686605834491528472_n.jpg',
  '/images/527879113_17964801899952595_5964286608704454038_n.jpg',
  '/images/522387787_17963236529952595_1550043071966160496_n.jpg',
  '/images/520463185_17962437248952595_8312504322118179750_n.jpg',
  '/images/515165763_17961184145952595_8500447883130795786_n.jpg',
  '/images/516232143_17961184094952595_7183067297816738076_n.jpg',
  '/images/491507343_17952670562952595_6303001782808274531_n.jpg',
  '/images/491441136_17952670526952595_7233438508814282228_n.jpg',
  '/images/489415892_17951294966952595_4830051359173161620_n.jpg',
];
export const PRODUCTS_DATABASE: Product[] = [];


import { getLiveWebsiteProductById, getLiveWebsiteProducts } from '../services/productService';

export function getProductById(id: string): Product | undefined {
  if (!id) return undefined;
  
  // 1. Try to fetch from live system products
  const liveProd = getLiveWebsiteProductById(id);
  if (liveProd) return liveProd;

  // 2. Try match by SKU or handle from all live products
  const allLive = getLiveWebsiteProducts();
  const matched = allLive.find(
    (p) =>
      p.id === id ||
      p.sku === id ||
      (typeof p.sku === 'string' && p.sku.toLowerCase() === id.toLowerCase()) ||
      (p.rawSystemProduct?.handle && p.rawSystemProduct.handle === id)
  );
  if (matched) return matched;

  // 3. Fallback to static database if present
  const found = PRODUCTS_DATABASE.find(
    (p) =>
      p.id === id ||
      p.sku === id ||
      (typeof p.sku === 'string' && p.sku.toLowerCase() === id.toLowerCase())
  );
  if (found) return found;

  return undefined;
}

export function getRelatedProducts(currentId: string, limit: number = 4): Product[] {
  try {
    const raw = typeof window !== 'undefined' ? localStorage.getItem('clothing_brand_products_v4') : null;
    if (raw) {
      const parsed: any[] = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed
          .filter((p) => p && p.id !== currentId)
          .map((p) => getProductById(p.id))
          .filter((p): p is Product => Boolean(p))
          .slice(0, limit);
      }
    }
  } catch (e) {}
  return PRODUCTS_DATABASE.filter((p) => p && p.id !== currentId).slice(0, limit);
}
