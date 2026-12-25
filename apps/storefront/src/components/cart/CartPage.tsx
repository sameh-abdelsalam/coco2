import React, { useEffect } from 'react';
import { Check, ShoppingBag } from 'lucide-react';
import { appPath } from '../../coco/paths';
import { forceScrollToTop } from '../../utils/useSmoothScroll';
import { CartItemsStep } from './CartItemsStep';
import { DeliveryStep } from './DeliveryStep';
import { PaymentStep } from './PaymentStep';
import { type Step, useCheckout } from './use-checkout';

const STEPS: { step: Step; label: string }[] = [
  { step: 1, label: 'المنتجات' },
  { step: 2, label: 'التوصيل' },
  { step: 3, label: 'الدفع' },
];

interface CartPageProps {
  onContinueShopping?: () => void;
  onSelectProduct?: (id: string) => void;
  onOrderCompleted?: (orderNumber: string) => void;
  initialStep?: Step;
}

export const CartPage: React.FC<CartPageProps> = ({ onContinueShopping, onSelectProduct, onOrderCompleted, initialStep = 1 as Step }) => {
  const checkout = useCheckout(initialStep, onOrderCompleted);
  const { cart, step } = checkout;
  const hasItems = !!cart && cart.items.length > 0;

  useEffect(() => {
    forceScrollToTop();
  }, [step]);

  const handleNavHome = () => {
    if (onContinueShopping) onContinueShopping();
    else window.location.href = appPath('/');
  };

  /** Any finished step opens at once; the next one only through the same checks as its button. */
  const open = (n: Step) => {
    if (n === step) return; // pressed again it would count as another checkout start
    if (n < step) checkout.setStep(n);
    else if (n === 2) checkout.goToDelivery();
    else if (n === 3) checkout.goToPayment();
  };

  return (
    <div dir="rtl" className="relative overflow-hidden w-full min-h-screen pt-32 sm:pt-36 pb-20 px-4 sm:px-6 lg:px-8 max-w-3xl mx-auto text-(--coco-text)">
      {/* Ambient Transparent Section Watermark behind blur */}
      <div
        aria-hidden="true"
        className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 select-none pointer-events-none z-0 whitespace-nowrap text-[80px] sm:text-[150px] md:text-[200px] lg:text-[250px] font-extrabold tracking-[0.14em] text-white/[0.022] uppercase"
      >
        السلة
      </div>

      <div className="text-center mb-6">
        <h1 className="text-2xl sm:text-3xl font-extrabold">سلة المشتريات</h1>
        {hasItems && (
          <ol aria-label="خطوات الطلب" className="flex items-center justify-center mt-5">
            {STEPS.map(({ step: n, label }) => (
              <li key={n} className="flex items-center">
                {n > 1 && <span aria-hidden="true" className={`w-6 sm:w-14 h-px mx-1 ${step >= n ? 'bg-(--coco-accent)' : 'bg-(--coco-line-strong)'}`} />}
                <button
                  type="button"
                  onClick={() => open(n)}
                  disabled={n > step + 1}
                  aria-current={n === step ? 'step' : undefined}
                  className={`min-h-11 px-2 flex items-center gap-2 text-sm font-medium cursor-pointer disabled:cursor-default ${n === step ? 'text-(--coco-text)' : 'text-(--coco-muted)'}`}
                >
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs ${n <= step ? 'bg-(--coco-accent) text-(--coco-accent-ink)' : 'border border-(--coco-line-strong)'}`}
                  >
                    {n < step ? <Check className="w-4 h-4" /> : n}
                  </span>
                  {label}
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>

      {!hasItems ? (
        <div className="py-16 text-center flex flex-col items-center gap-4 bg-(--coco-surface) rounded-(--coco-radius) border border-(--coco-line) p-8">
          <ShoppingBag className="w-14 h-14 text-(--coco-faint)" />
          <h2 className="text-xl font-bold">سلة المشتريات فارغة</h2>
          <p className="text-(--coco-muted) text-sm">أضف منتجًا إلى السلة لبدء الطلب.</p>
          <button
            onClick={handleNavHome}
            className="min-h-12 px-8 rounded-(--coco-radius) bg-(--coco-accent) text-(--coco-accent-ink) font-bold text-sm hover:bg-(--coco-accent-hover) transition-colors cursor-pointer"
          >
            تصفح المنتجات
          </button>
        </div>
      ) : (
        <div className="bg-transparent sm:bg-(--coco-surface) rounded-none sm:rounded-(--coco-radius) border-0 sm:border sm:border-(--coco-line) p-0 sm:p-8 shadow-none sm:shadow-xl">
          {step === 1 && <CartItemsStep checkout={checkout} onSelectProduct={onSelectProduct} />}
          {step === 2 && <DeliveryStep checkout={checkout} />}
          {step === 3 && <PaymentStep checkout={checkout} />}
        </div>
      )}
    </div>
  );
};
