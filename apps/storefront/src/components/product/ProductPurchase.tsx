import React, { useRef, useState } from 'react';
import { ShoppingBag, Zap } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { addToCart } from '../../services/cartService';
import { priceLabels, WebsiteProduct } from '../../services/productService';
import { useVariantChoice } from './use-variant-choice';

const MAX_QUANTITY = 99;

interface ProductPurchaseProps {
  product: WebsiteProduct;
  choice: ReturnType<typeof useVariantChoice>;
  onOpenCheckout?: () => void;
  /** A theme's own words for the two buttons (data-buy-label, data-add-label on the order form). */
  buyLabel?: string;
  addLabel?: string;
}

/** Title, price, variant choices, quantity and the two buy buttons. */
export const ProductPurchase: React.FC<ProductPurchaseProps> = ({ product, choice, onOpenCheckout, buyLabel, addLabel }) => {
  const { showToast } = useToast();
  const [picked, setPicked] = useState<number | null>(null);
  const quantity = picked ?? 1;
  const [busy, setBusy] = useState(false);
  const addingRef = useRef(false);
  const { variant, buyable } = choice;

  const labels = variant ? priceLabels(variant.price, variant.compareAtPrice) : product;

  const add = async (mode: 'add' | 'set' | 'keep'): Promise<boolean> => {
    if (!variant || !buyable) {
      showToast('عفواً، هذا الاختيار غير متوفر حالياً', 'error');
      return false;
    }
    if (addingRef.current) return false;
    addingRef.current = true;
    setBusy(true);
    try {
      const problem = await addToCart(product.id, variant.id, quantity, mode);
      if (problem) {
        showToast(problem, 'warning');
        return false;
      }
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر إضافة المنتج للسلة', 'error');
      return false;
    } finally {
      addingRef.current = false;
      setBusy(false);
    }
  };

  const handleAddToCart = async () => {
    if (!(await add('add'))) return;
    setPicked(null); // that choice is in the cart now: buy now after it keeps the cart's quantity
    showToast('تمت الإضافة للسلة بنجاح', 'success');
  };

  const handleBuyNow = async () => {
    // An untouched selector (it starts at 1 on every visit) never lowers what the cart already holds.
    if (await add(picked === null ? 'keep' : 'set')) onOpenCheckout?.();
  };

  const optionRow = (title: string, values: string[], selected: string, available: (v: string) => boolean, select: (v: string) => void) => (
    <div className="flex flex-col gap-2.5">
      <span className="text-xs font-semibold text-(--coco-text-2) flex items-center justify-between">
        <span>
          {title}: <strong className="text-(--coco-accent)">{selected}</strong>
        </span>
      </span>

      <div className="flex items-center gap-2.5 flex-wrap">
        {values.map((val) => {
          const isDisabled = !available(val);
          const isSelected = selected === val;
          return (
            <button
              key={val}
              onClick={() => !isDisabled && select(val)}
              aria-pressed={isSelected}
              disabled={isDisabled}
              title={isDisabled ? `غير متاح بالمخزن (${val})` : `اختيار ${val}`}
              className={`px-4 py-2 rounded-(--coco-radius) text-sm font-bold transition-all border ${
                isDisabled
                  ? 'bg-(--coco-surface-2) border-red-500/20 text-(--coco-faint) line-through opacity-40 cursor-not-allowed'
                  : isSelected
                    ? 'bg-(--coco-accent) text-(--coco-accent-ink) border-(--coco-accent) shadow-md shadow-(color:--coco-accent)/20 cursor-pointer'
                    : 'bg-(--coco-surface) border-(--coco-line) text-(--coco-text-2) hover:border-(--coco-line-strong) hover:text-(--coco-text) cursor-pointer'
              }`}
            >
              <span>{val}</span>
              {isDisabled && <span className="text-[10px] mr-1 text-(--coco-danger) font-normal">(نفد)</span>}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="lg:col-span-5 flex flex-col justify-start gap-4 sm:gap-5 p-0 sm:p-1 h-full">
      {/* Title */}
      <div data-coco-part="form-title" className="space-y-2">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-(--coco-text) tracking-tight leading-tight">{product.title}</h1>
        {product.subtitle && <p className="text-xs sm:text-sm text-(--coco-accent) font-medium leading-relaxed mt-1">{product.subtitle}</p>}
      </div>

      {/* Price & Discount */}
      <div data-coco-part="form-price" className="flex items-baseline gap-3">
        <span className="text-3xl sm:text-4xl font-extrabold text-(--coco-accent)">{labels.price}</span>
        {labels.oldPrice && <span className="text-lg text-(--coco-faint) line-through font-medium">{labels.oldPrice}</span>}
        {labels.discount && <span className="text-xs px-2.5 py-0.5 rounded bg-red-500/20 text-(--coco-danger) font-bold border border-red-500/30">وفر {labels.discount}</span>}
      </div>

      {/* Variant choices: main names, then the sub names of the picked main */}
      {choice.showChoices && (
        <div data-coco-part="form-options" className="flex flex-col gap-4">
          {optionRow('النوع', choice.mains, choice.main, choice.mainAvailable, choice.setMain)}
          {choice.subs.length > 0 && optionRow('الاختيار', choice.subs, choice.sub, choice.subAvailable, choice.setSub)}
        </div>
      )}

      {/* Availability Alert */}
      {!buyable && (
        <div
          data-coco-part="form-stock"
          className="p-3.5 rounded-(--coco-radius) bg-red-500/10 border border-red-500/30 text-(--coco-danger) text-xs font-semibold flex items-center gap-2.5"
        >
          <div className="w-2 h-2 rounded-full bg-red-500" />
          <span>{choice.showChoices ? 'عفواً! هذا الاختيار نفد من المخزون وغير متاح للشراء حالياً' : 'عفواً! هذا المنتج نفد من المخزون وغير متاح للشراء حالياً'}</span>
        </div>
      )}

      {/* Quantity Selector & Action CTAs */}
      <div data-coco-part="form-actions" className="flex flex-col sm:flex-row items-stretch gap-3.5 pt-1">
        <div
          data-coco-part="form-quantity"
          className="flex items-center justify-between border border-(--coco-line) bg-(--coco-surface) rounded-(--coco-radius) px-3 py-2 sm:w-36 shrink-0"
        >
          <button
            type="button"
            aria-label="تقليل الكمية"
            onClick={() => setPicked(Math.max(1, quantity - 1))}
            disabled={quantity <= 1 || !buyable}
            className="w-8 h-8 rounded-lg bg-(--coco-soft) hover:bg-(--coco-soft-2) text-(--coco-text) flex items-center justify-center text-lg font-bold disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            -
          </button>
          <span className="text-base font-bold text-(--coco-text) px-2">{quantity}</span>
          <button
            type="button"
            aria-label="زيادة الكمية"
            onClick={() => setPicked(Math.min(MAX_QUANTITY, quantity + 1))}
            disabled={!buyable || quantity >= MAX_QUANTITY}
            className="w-8 h-8 rounded-lg bg-(--coco-soft) hover:bg-(--coco-soft-2) text-(--coco-text) flex items-center justify-center text-lg font-bold disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            +
          </button>
        </div>

        <button
          data-coco-part="form-add"
          onClick={handleAddToCart}
          disabled={!buyable || busy}
          className={`flex-1 inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-(--coco-radius) border font-bold text-sm transition-all ${
            !buyable
              ? 'bg-(--coco-soft-2) border-(--coco-line-strong) text-(--coco-faint) cursor-not-allowed opacity-50'
              : 'border-(--coco-accent)/40 bg-(--coco-accent)/10 hover:bg-(--coco-accent)/20 text-(--coco-accent) cursor-pointer'
          }`}
        >
          <ShoppingBag className="w-4 h-4" />
          <span>{buyable ? addLabel || 'أضف إلى السلة' : 'غير متوفر بالمخزن'}</span>
        </button>
      </div>

      {/* Buy Now Primary CTA */}
      <button
        data-coco-part="form-buy"
        onClick={handleBuyNow}
        disabled={!buyable || busy}
        className={`w-full inline-flex items-center justify-center gap-2.5 px-6 py-4 rounded-(--coco-radius) font-extrabold text-base transition-all ${
          !buyable
            ? 'bg-(--coco-soft-2) text-(--coco-faint) cursor-not-allowed opacity-50 shadow-none border border-(--coco-line-strong)'
            : 'bg-(--coco-accent) hover:bg-(--coco-accent-hover) text-(--coco-accent-ink) shadow-xl shadow-(color:--coco-accent)/25 transform hover:-translate-y-0.5 cursor-pointer'
        }`}
      >
        <Zap className={`w-5 h-5 ${buyable ? 'fill-(--coco-accent-ink)' : 'fill-(--coco-faint)'}`} />
        <span>{buyable ? buyLabel || 'اشترِ الآن مباشرة' : 'غير متاح للطلب الآن'}</span>
      </button>
    </div>
  );
};
