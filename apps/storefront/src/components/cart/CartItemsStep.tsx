import React from 'react';
import { AlertCircle, ArrowLeft, Minus, Plus, Trash2 } from 'lucide-react';
import { thumb } from '../../coco/images';
import { formatEGP } from '../../coco/money';
import { OrderSummary } from './OrderSummary';
import { primaryCls, StepActions, StepHead } from './checkout-ui';
import type { Checkout } from './use-checkout';

interface CartItemsStepProps {
  checkout: Checkout;
  onSelectProduct?: (id: string) => void;
}

const quantityBtn =
  'w-10 h-10 flex items-center justify-center text-(--coco-text) hover:bg-(--coco-soft-2) rounded-(--coco-radius) transition-colors cursor-pointer disabled:opacity-40';

/** Step 1: the cart's lines as the server priced them. */
export const CartItemsStep: React.FC<CartItemsStepProps> = ({ checkout, onSelectProduct }) => {
  const { cart, busy } = checkout;
  if (!cart) return null;

  return (
    <div className="flex flex-col gap-5">
      <StepHead title="منتجات السلة" text="راجع المنتجات والكميات قبل المتابعة." />

      {cart.problems.products && (
        <div role="alert" className="p-3 rounded-(--coco-radius) bg-amber-500/10 border border-amber-500/30 text-(--coco-warn) text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{cart.problems.products}</span>
        </div>
      )}

      <ul className="divide-y divide-(--coco-line) border-y border-(--coco-line)">
        {cart.items.map((item, idx) => (
          <li key={`${item.productId}-${item.variantId}`} className="py-4 flex gap-3 sm:gap-4">
            <button
              type="button"
              tabIndex={-1}
              aria-hidden="true"
              onClick={() => onSelectProduct?.(item.productId)}
              className="w-20 h-20 shrink-0 rounded-(--coco-radius) overflow-hidden bg-(--coco-surface) border border-(--coco-line) cursor-pointer"
            >
              {item.image && <img src={thumb(item.image)} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="w-full h-full object-cover" />}
            </button>

            <div className="flex-1 min-w-0 flex flex-col gap-2">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onSelectProduct?.(item.productId)}
                    className="block text-right text-sm sm:text-base font-medium text-(--coco-text) hover:text-(--coco-accent) transition-colors cursor-pointer"
                  >
                    {item.name}
                  </button>
                  {item.variantName && <span className="block text-xs text-(--coco-muted) mt-0.5">{item.variantName}</span>}
                  {item.availability === 'sold_out' && <span className="block text-xs text-(--coco-danger) font-medium mt-0.5">نفدت الكمية</span>}
                </div>
                <div className="text-left shrink-0">
                  <span className="block text-sm sm:text-base font-bold text-(--coco-text)">{formatEGP(item.unitPrice * item.quantity)}</span>
                  {item.quantity > 1 && <span className="block text-xs text-(--coco-muted) mt-0.5">سعر القطعة {formatEGP(item.unitPrice)}</span>}
                </div>
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center border border-(--coco-line) rounded-(--coco-radius)">
                  <button
                    type="button"
                    aria-label={`تقليل كمية ${item.name}`}
                    onClick={() => checkout.changeQuantity(idx, item.quantity - 1)}
                    disabled={busy || item.quantity <= 1}
                    className={quantityBtn}
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span aria-live="polite" className="min-w-8 text-center text-sm font-bold text-(--coco-text)">
                    {item.quantity}
                  </span>
                  <button
                    type="button"
                    aria-label={`زيادة كمية ${item.name}`}
                    onClick={() => checkout.changeQuantity(idx, item.quantity + 1)}
                    disabled={busy || item.quantity >= 99}
                    className={quantityBtn}
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => checkout.removeItem(idx)}
                  disabled={busy}
                  aria-label={`حذف ${item.name} من السلة`}
                  className="min-h-10 px-2 flex items-center gap-1.5 text-xs text-(--coco-muted) hover:text-(--coco-danger) transition-colors cursor-pointer disabled:opacity-40"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>حذف</span>
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>

      <OrderSummary cart={cart} />

      <StepActions>
        <button type="button" onClick={checkout.goToDelivery} disabled={!!cart.problems.products} className={primaryCls}>
          <span>متابعة إلى بيانات التوصيل</span>
          <ArrowLeft className="w-4 h-4" />
        </button>
      </StepActions>
    </div>
  );
};
