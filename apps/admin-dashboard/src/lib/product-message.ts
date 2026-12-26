import { formatMoney } from '@/lib/money';
import { productPriceRange, type Product } from '@/lib/products-data';

const cut = (text: string, max: number) => (text.length <= max ? text : max > 3 ? `${text.slice(0, max - 3).trimEnd()}...` : '');

/**
 * A product's details as a ready message for a chat (owner, 2026-12-26); the merchant may edit it
 * before sending. It fits in `room` letters by shortening the options and the description, never the
 * price or the link; empty when even those do not fit.
 */
export function productMessage(p: Product, storeAddress: string, room = 1000): string {
  const { min, max } = productPriceRange(p);
  const before = p.variants.length === 1 ? (p.variants[0].compareAtPrice ?? 0) : 0;
  const price = min === max ? formatMoney(min) : `من ${formatMoney(min)} إلى ${formatMoney(max)}`;
  const options = p.hasVariants === false || p.variants.length < 2 ? [] : p.variants.filter((v) => v.stock > 0).map((v) => v.name);
  const head = `${p.name}\nالسعر: ${price}${before > min ? ` بدلًا من ${formatMoney(before)}` : ''}`;
  const link = storeAddress && p.status !== 'draft' ? `https://${storeAddress}/product/${p.id}` : '';
  let left = room - head.length - link.length - 3; // three line breaks
  if (left < 0) return '';
  const available = options.length ? cut(`المتاح: ${options.join('، ')}`, Math.min(300, left)) : '';
  left -= available.length;
  const about = cut((p.storePage?.shortDescription || p.description || '').trim(), Math.min(300, left));
  return [head, available, about, link].filter(Boolean).join('\n');
}
