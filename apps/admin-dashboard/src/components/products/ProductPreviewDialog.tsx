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
        <div role="dialog" aria-modal="true" aria-labelledby="view-product-title" data-state={presence.state} className="motion-dialog bg-white rounded-surface border border-[#E2E5EB] shadow-2xl max-w-lg w-full overflow-hidden">
          <div className="p-5 border-b border-[#E2E5EB] flex items-center justify-between bg-[#F1F5F9]">
            <div className="flex items-center gap-3">
              <ProductThumb src={shown.image} alt={shown.name} />
              <div>
                <h3 id="view-product-title" className="text-base font-bold text-[#1E2022]">{shown.name}</h3>
                <span className="text-xs text-[#64748B]">
                  {shown.category} - <span className="font-mono">{shown.code}</span>
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="w-8 h-8 rounded-icon bg-white hover:bg-[#F1F5F9] border border-[#E2E5EB] flex items-center justify-center text-[#1E2022] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-5 space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3 p-3 rounded-container bg-[#F1F5F9] border border-[#E2E5EB] text-center">
              <div>
                <span className="text-[#64748B] block">سعر البيع</span>
                <span className="font-bold text-[#1E2022] block mt-0.5">{priceLabel(shown)}</span>
              </div>
              <div>
                <span className="text-[#64748B] block">المخزون</span>
                <span className={cn('font-bold block mt-0.5', STOCK_TEXT_COLOR[stockStatusOf(productStock(shown))])}>
                  {productStock(shown)} قطعة
                </span>
              </div>
            </div>
            <div className="rounded-container border border-[#E2E5EB] divide-y divide-[#E2E5EB]">
              {shown.variants.map((x) => (
                <div key={x.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <VariantTag name={x.name} />
                  <span className="font-mono text-[11px] text-[#64748B]">{x.sku}</span>
                  <span className="font-bold text-[#1E2022]">{money(x.price)}</span>
                  <span className={cn('font-bold', STOCK_TEXT_COLOR[stockStatusOf(x.stock)])}>{x.stock}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="p-4 border-t border-[#E2E5EB] bg-[#F1F5F9] flex justify-end">
            <button
              onClick={onClose}
              className="px-4 py-2 bg-white text-[#1E2022] hover:bg-[#F1F5F9] border border-[#E2E5EB] font-bold rounded-control cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        </div>
      </div>
    </ModalOverlay>
  );
};
