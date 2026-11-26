import React, { useEffect, useState } from 'react';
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
}

/** Title, price, variant choices, quantity and the two buy buttons. */
export const ProductPurchase: React.FC<ProductPurchaseProps> = ({ product, choice, onOpenCheckout }) => {
  const { showToast } = useToast();
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const { variant, buyable } = choice;

  useEffect(() => {
    setQuantity(1);
  }, [product.id]);

  const labels = variant ? priceLabels(variant.price, variant.compareAtPrice) : product;

  const add = async (): Promise<boolean> => {
    if (!variant || !buyable) {
      showToast('عفواً، هذا الاختيار غير متوفر حالياً', 'error');
      return false;
    }
    setBusy(true);
    try {
      const problem = await addToCart(product.id, variant.id, quantity);
      if (problem) {
        showToast(problem, 'warning');
        return false;
      }
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر إضافة المنتج للسلة', 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleAddToCart = async () => {
    if (await add()) showToast('تمت الإضافة للسلة بنجاح', 'success');
  };

  const handleBuyNow = async () => {
    if (await add()) onOpenCheckout?.();
  };

  const optionRow = (
    title: string,
    values: string[],
    selected: string,
    available: (v: string) => boolean,
    select: (v: string) => void
  ) => (
    <div className="flex flex-col gap-2.5">
      <label className="text-xs font-semibold text-neutral-300 flex items-center justify-between">
        <span>
          {title}: <strong className="text-[#d8f946]">{selected}</strong>
        </span>
      </label>

      <div className="flex items-center gap-2.5 flex-wrap">
        {values.map((val) => {
          const isDisabled = !available(val);
          const isSelected = selected === val;
          return (
            <button
              key={val}
              onClick={() => !isDisabled && select(val)}
              disabled={isDisabled}
              title={isDisabled ? `غير متاح بالمخزن (${val})` : `اختيار ${val}`}
              className={`px-4 py-2 rounded-xl text-sm font-bold transition-all border ${
                isDisabled
                  ? 'bg-[#121214] border-red-500/20 text-neutral-500 line-through opacity-40 cursor-not-allowed'
                  : isSelected
                  ? 'bg-[#d8f946] text-black border-[#d8f946] shadow-md shadow-[#d8f946]/20 cursor-pointer'
                  : 'bg-[#18181a] border-white/10 text-neutral-300 hover:border-white/30 hover:text-white cursor-pointer'
              }`}
            >
              <span>{val}</span>
              {isDisabled && <span className="text-[10px] mr-1 text-red-400 font-normal">(نفد)</span>}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="lg:col-span-5 flex flex-col justify-start gap-4 sm:gap-5 p-0 sm:p-1 h-full">
      {/* Title */}
      <div className="space-y-2">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight leading-tight">
          {product.title}
        </h1>
        {product.subtitle && (
          <p className="text-xs sm:text-sm text-[#d8f946] font-medium leading-relaxed mt-1">
            {product.subtitle}
          </p>
        )}
      </div>

      {/* Price & Discount */}
      <div className="flex items-baseline gap-3">
        <span className="text-3xl sm:text-4xl font-extrabold text-[#d8f946]">{labels.price}</span>
        {labels.oldPrice && (
          <span className="text-lg text-neutral-500 line-through font-medium">{labels.oldPrice}</span>
        )}
        {labels.discount && (
          <span className="text-xs px-2.5 py-0.5 rounded bg-red-500/20 text-red-400 font-bold border border-red-500/30">
            وفر {labels.discount}
          </span>
        )}
      </div>

      {/* Variant choices: main names, then the sub names of the picked main */}
      {choice.showChoices && (
        <div className="flex flex-col gap-4">
          {optionRow('النوع', choice.mains, choice.main, choice.mainAvailable, choice.setMain)}
          {choice.subs.length > 0 &&
            optionRow('الاختيار', choice.subs, choice.sub, choice.subAvailable, choice.setSub)}
        </div>
      )}

      {/* Availability Alert */}
      {!buyable && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-semibold flex items-center gap-2.5">
          <div className="w-2 h-2 rounded-full bg-red-500" />
          <span>
            {choice.showChoices ? 'عفواً! هذا الاختيار نفد من المخزون وغير متاح للشراء حالياً' : 'عفواً! هذا المنتج نفد من المخزون وغير متاح للشراء حالياً'}
          </span>
        </div>
      )}

      {/* Quantity Selector & Action CTAs */}
      <div className="flex flex-col sm:flex-row items-stretch gap-3.5 pt-1">
        <div className="flex items-center justify-between border border-white/10 bg-[#18181a] rounded-xl px-3 py-2 sm:w-36 shrink-0">
          <button
            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            disabled={quantity <= 1 || !buyable}
            className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 text-white flex items-center justify-center text-lg font-bold disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            -
          </button>
          <span className="text-base font-bold text-white px-2">{quantity}</span>
          <button
            onClick={() => setQuantity((q) => Math.min(MAX_QUANTITY, q + 1))}
            disabled={!buyable || quantity >= MAX_QUANTITY}
            className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 text-white flex items-center justify-center text-lg font-bold disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            +
          </button>
        </div>

        <button
          onClick={handleAddToCart}
          disabled={!buyable || busy}
          className={`flex-1 inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl border font-bold text-sm transition-all ${
            !buyable
              ? 'bg-neutral-800/80 border-neutral-700 text-neutral-500 cursor-not-allowed opacity-50'
              : 'border-[#d8f946]/40 bg-[#d8f946]/10 hover:bg-[#d8f946]/20 text-[#d8f946] cursor-pointer'
          }`}
        >
          <ShoppingBag className="w-4 h-4" />
          <span>{buyable ? 'أضف إلى السلة' : 'غير متوفر بالمخزن'}</span>
        </button>
      </div>

      {/* Buy Now Primary CTA */}
      <button
        onClick={handleBuyNow}
        disabled={!buyable || busy}
        className={`w-full inline-flex items-center justify-center gap-2.5 px-6 py-4 rounded-xl font-extrabold text-base transition-all ${
          !buyable
            ? 'bg-neutral-800 text-neutral-500 cursor-not-allowed opacity-50 shadow-none border border-neutral-700'
            : 'bg-[#d8f946] hover:bg-[#c2e438] text-black shadow-xl shadow-[#d8f946]/25 transform hover:-translate-y-0.5 cursor-pointer'
        }`}
      >
        <Zap className={`w-5 h-5 ${buyable ? 'fill-black' : 'fill-neutral-500'}`} />
        <span>{buyable ? 'اشترِ الآن مباشرة' : 'غير متاح للطلب الآن'}</span>
      </button>
    </div>
  );
};
