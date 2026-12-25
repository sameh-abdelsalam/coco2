import React from 'react';
import { inStock, type WebsiteProduct } from '../services/productService';

/** The small mark on a product card's picture: sold out, or else its discount. */
export const CardBadge: React.FC<{ product: WebsiteProduct; className: string }> = ({ product, className }) => {
  const soldOut = !inStock(product);
  if (!soldOut && !product.discount) return null;
  return (
    <span
      className={`absolute z-10 px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
        soldOut ? 'bg-red-600/80 text-white border-red-500/50' : 'bg-red-500/20 text-red-400 border-red-500/30'
      } ${className}`}
    >
      {soldOut ? 'نفدت الكمية' : `خصم ${product.discount}`}
    </span>
  );
};
