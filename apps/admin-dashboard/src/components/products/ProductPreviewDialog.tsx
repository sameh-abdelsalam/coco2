import React from 'react';
import { X } from 'lucide-react';
import { cn } from 'cn';
import { VariantTag } from '@/components/data-table';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import { STOCK_TEXT_COLOR, productStock, stockStatusOf, type Product } from '@/lib/products-data';
import { formatMoney as money } from '@/lib/money';
import { ProductThumb } from './ProductCells';
import { priceLabel } from './products-list-config';

/** Product preview: price, stock and every variant. `product` is null when closed (the last one stays shown while it fades out). */
export const ProductPreviewDialog: React.FC<{ product: Product | null; onClose: () => void }> = ({ product, onClose }) => {
  const presence = usePresence(product);
  if (!presence.mounted) return null;
  const shown = presence.value;
  return (
    <ModalOverlay>
      <div data-state={presence.state} className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-[100] backdrop-blur-sm">
        <div role="dialog" aria-modal="true" aria-labelledby="view-product-title" data-state={presence.state} className="motion-dialog bg-white rounded-surface border border-[#E6E6E6] shadow-2xl max-w-lg w-full overflow-hidden">
          <div className="p-5 border-b border-[#E6E6E6] flex items-center justify-between bg-[#EAF7F0]">
            <div className="flex items-center gap-3">
              <ProductThumb src={shown.image} alt={shown.name} />
              <div>
                <h3 id="view-product-title" className="text-base font-bold text-[#333333]">{shown.name}</h3>
                <span className="text-xs text-[#555555]">
                  {shown.category} - <span className="font-mono">{shown.code}</span>
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="w-8 h-8 rounded-icon bg-white hover:bg-[#EAF7F0] border border-[#E6E6E6] flex items-center justify-center text-[#333333] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-5 space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3 p-3 rounded-container bg-[#EAF7F0] border border-[#E6E6E6] text-center">
              <div>
                <span className="text-[#555555] block">سعر البيع</span>
                <span className="font-bold text-[#333333] block mt-0.5">{priceLabel(shown)}</span>
              </div>
              <div>
                <span className="text-[#555555] block">المخزون</span>
                <span className={cn('font-bold block mt-0.5', STOCK_TEXT_COLOR[stockStatusOf(productStock(shown))])}>
                  {productStock(shown)} قطعة
                </span>
              </div>
            </div>
            <div className="rounded-container border border-[#E6E6E6] divide-y divide-[#E6E6E6]">
              {shown.variants.map((x) => (
                <div key={x.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <VariantTag name={x.name} />
                  <span className="font-mono text-[12.5px] text-[#555555]">{x.sku}</span>
                  <span className="font-bold text-[#333333]">{money(x.price)}</span>
                  <span className={cn('font-bold', STOCK_TEXT_COLOR[stockStatusOf(x.stock)])}>{x.stock}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="p-4 border-t border-[#E6E6E6] bg-[#EAF7F0] flex justify-end">
            <button
              onClick={onClose}
              className="px-4 py-2 bg-white text-[#333333] hover:bg-[#EAF7F0] border border-[#E6E6E6] font-bold rounded-control cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        </div>
      </div>
    </ModalOverlay>
  );
};
