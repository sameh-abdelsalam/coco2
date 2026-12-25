import React from 'react';
import { Package } from 'lucide-react';
import type { Product } from '@/lib/products-data';
import { formatMoney as money } from '@/lib/money';
import { PER_VARIANT, piecePrice } from './products-list-config';

/** Sale price of one piece, with the price before discount struck through under it. */
export const PriceCell = ({ p }: { p: Product }) => {
  const x = piecePrice(p);
  if (!x) return <span className="text-xs font-bold text-[var(--c-text-2)]">{PER_VARIANT}</span>;
  const { price, before } = x;
  return (
    <span className="inline-flex flex-col items-center max-md:items-start leading-tight">
      <span className="font-bold text-[var(--c-text)]">{money(price)}</span>
      {before !== undefined && <span className="text-[11px] text-[var(--c-muted)] line-through">{money(before)}</span>}
    </span>
  );
};

/** The product (or variant) image, or a package icon when there is none. */
export const ProductThumb: React.FC<{ src?: string; alt: string }> = ({ src, alt }) =>
  src ? (
    <img src={src} alt={alt} className="w-9 h-9 rounded-icon object-cover border border-[var(--c-line)] mx-auto" />
  ) : (
    <div className="w-9 h-9 rounded-icon bg-[var(--c-brand-soft)] border border-[var(--c-line)] flex items-center justify-center mx-auto" aria-hidden="true">
      <Package className="w-4 h-4 text-[var(--c-muted)]" />
    </div>
  );
