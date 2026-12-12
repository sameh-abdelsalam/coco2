import { thumb } from '../../coco/images';
import React from 'react';
import { AlertCircle, ArrowLeft, Minus, Plus, Trash2 } from 'lucide-react';
import { formatEGP } from '../../coco/money';
import type { Checkout } from './use-checkout';

interface CartItemsStepProps {
  checkout: Checkout;
  onSelectProduct?: (id: string) => void;
}

/** Step 1: the cart's lines as the server priced them. */
export const CartItemsStep: React.FC<CartItemsStepProps> = ({ checkout, onSelectProduct }) => {
  const { cart, busy } = checkout;
  if (!cart) return null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between pb-3 border-b border-white/10">
        <h2 className="text-base sm:text-lg font-bold text-white">مراجعة القطع والكميات ({cart.items.length})</h2>
        <span className="text-xs text-neutral-400">تحقق من الاختيارات والكميات</span>
      </div>

      {cart.problems.products && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{cart.problems.products}</span>
        </div>
      )}

      <div className="flex flex-col divide-y divide-white/10 sm:divide-y-0 sm:gap-3.5">
        {cart.items.map((item, idx) => (
          <div
            key={`${item.productId}-${item.variantId}`}
            className="py-3.5 sm:p-3.5 sm:rounded-2xl bg-transparent sm:bg-[#121214] border-0 sm:border sm:border-white/5 flex flex-row items-center gap-3 sm:gap-4"
          >
            <div
              onClick={() => onSelectProduct?.(item.productId)}
              className="w-16 h-16 sm:w-20 sm:h-20 shrink-0 rounded-xl overflow-hidden bg-[#18181a] border border-white/10 cursor-pointer"
            >
              {item.image && <img src={thumb(item.image)} alt={item.name} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="w-full h-full object-cover" />}
            </div>

            <div className="flex-1 min-w-0 flex flex-col gap-0.5 text-right">
              <h3
                onClick={() => onSelectProduct?.(item.productId)}
                className="text-xs sm:text-sm font-bold text-white truncate cursor-pointer hover:text-[#d8f946] transition-colors"
              >
                {item.name}
              </h3>

              {item.variantName && (
                <div className="flex items-center gap-2 text-[11px] text-neutral-400">
                  <span>
                    الاختيار: <strong className="text-white">{item.variantName}</strong>
                  </span>
                </div>
              )}
              {item.availability === 'sold_out' && <span className="text-[11px] text-red-400 font-semibold">نفدت الكمية</span>}

              <span className="text-xs sm:text-sm font-extrabold text-[#d8f946] mt-0.5">{formatEGP(item.unitPrice)}</span>
            </div>

            <div className="flex flex-col sm:flex-row items-end sm:items-center gap-2 shrink-0">
              <div className="flex items-center gap-1.5 sm:gap-2 border border-white/10 bg-[#171719] rounded-lg px-1.5 py-0.5 sm:px-2 sm:py-1">
                <button
                  type="button"
                  aria-label={`تقليل كمية ${item.name}`}
                  onClick={() => checkout.changeQuantity(idx, item.quantity - 1)}
                  disabled={busy}
                  className="w-5 h-5 sm:w-6 sm:h-6 rounded bg-white/5 hover:bg-white/10 text-white flex items-center justify-center text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="text-xs font-bold text-white px-1">{item.quantity}</span>
                <button
                  type="button"
                  aria-label={`زيادة كمية ${item.name}`}
                  onClick={() => checkout.changeQuantity(idx, item.quantity + 1)}
                  disabled={busy || item.quantity >= 99}
                  className="w-5 h-5 sm:w-6 sm:h-6 rounded bg-white/5 hover:bg-white/10 text-white flex items-center justify-center text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>

              <button
                onClick={() => checkout.removeItem(idx)}
                disabled={busy}
                title="حذف القطعة"
                aria-label={`حذف ${item.name} من السلة`}
                className="text-neutral-400 hover:text-red-400 p-1 sm:p-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="text-center sm:text-right">
          <span className="text-xs text-neutral-400 block">إجمالي سعر القطع:</span>
          <span className="text-xl font-extrabold text-[#d8f946]">{formatEGP(cart.totals.products)}</span>
        </div>

        <button
          onClick={checkout.goToDelivery}
          disabled={!!cart.problems.products}
          className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-[#d8f946] hover:bg-[#c2e438] text-black font-extrabold text-xs sm:text-sm transition-all shadow-lg cursor-pointer flex items-center justify-center gap-2"
        >
          <span>متابعة إلى بيانات التوصيل</span>
          <ArrowLeft className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
