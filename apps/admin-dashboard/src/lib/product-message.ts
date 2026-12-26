import { formatMoney } from '@/lib/money';
import { productPriceRange, type Product } from '@/lib/products-data';

/** A product's details as a ready message for a chat (owner, 2026-12-26); the merchant may edit it before sending. */
export function productMessage(p: Product, storeAddress: string): string {
  const { min, max } = productPriceRange(p);
  const before = p.variants.length === 1 ? (p.variants[0].compareAtPrice ?? 0) : 0;
  const price = min === max ? formatMoney(min) : `من ${formatMoney(min)} إلى ${formatMoney(max)}`;
  const options = p.hasVariants === false || p.variants.length < 2 ? [] : p.variants.filter((v) => v.stock > 0).map((v) => v.name);
  const about = (p.storePage?.shortDescription || p.description || '').trim();
  return [
    p.name,
    `السعر: ${price}${before > min ? ` بدلًا من ${formatMoney(before)}` : ''}`,
    options.length > 0 && `المتاح: ${options.join('، ')}`,
    about.length > 300 ? `${about.slice(0, 300).trimEnd()}...` : about,
    storeAddress && p.status !== 'draft' && `https://${storeAddress}/product/${p.id}`,
  ]
    .filter(Boolean)
    .join('\n');
}
