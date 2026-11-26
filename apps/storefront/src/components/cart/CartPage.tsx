import React, { useEffect } from 'react';
import { ArrowLeft, CreditCard, MapPin, ShoppingBag } from 'lucide-react';
import { appPath } from '../../koko/paths';
import { forceScrollToTop } from '../../utils/useSmoothScroll';
import { CartItemsStep } from './CartItemsStep';
import { DeliveryStep } from './DeliveryStep';
import { PaymentStep } from './PaymentStep';
import { Step, useCheckout } from './use-checkout';

interface CartPageProps {
  onContinueShopping?: () => void;
  onSelectProduct?: (id: string) => void;
  onOrderCompleted?: (orderNumber: string) => void;
  initialStep?: Step;
}

export const CartPage: React.FC<CartPageProps> = ({
  onContinueShopping,
  onSelectProduct,
  onOrderCompleted,
  initialStep = 1 as Step,
}) => {
  const checkout = useCheckout(initialStep, onOrderCompleted);
  const { cart, step, setStep } = checkout;
  const hasItems = !!cart && cart.items.length > 0;

  useEffect(() => {
    forceScrollToTop();
  }, [step]);

  const handleNavHome = () => {
    if (onContinueShopping) onContinueShopping();
    else window.location.href = appPath('/');
  };

  const pillCls = (n: Step) =>
    `flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all border inline-flex items-center justify-center gap-1.5 ${
      step === n
        ? 'bg-[#d8f946] text-black border-[#d8f946] shadow-md shadow-[#d8f946]/20'
        : step > n
        ? 'bg-[#d8f946]/10 text-[#d8f946] border-[#d8f946]/30'
        : 'bg-white/5 text-neutral-400 border-white/10'
    }`;

  return (
    <div dir="rtl" className="relative overflow-hidden w-full min-h-screen pt-32 sm:pt-36 pb-20 px-4 sm:px-6 lg:px-8 w-[min(100%-2rem,1240px)] mx-auto text-white">
      {/* Ambient Transparent Section Watermark behind blur */}
      <div
        aria-hidden="true"
        className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 select-none pointer-events-none z-0 whitespace-nowrap text-[80px] sm:text-[150px] md:text-[200px] lg:text-[250px] font-extrabold tracking-[0.14em] text-white/[0.022] uppercase"
      >
        SHOPPING CART
      </div>

      {/* Top Header */}
      <div className="text-center mb-8 pb-6 border-b border-white/[0.08]">
        <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight flex items-center justify-center gap-3">
          <ShoppingBag className="w-7 h-7 sm:w-9 sm:h-9 text-[#d8f946]" />
          <span>سلة المشتريات والطلب السريع</span>
        </h1>
        <p className="text-xs sm:text-sm text-neutral-400 mt-1">إتمام الطلب في خطوات سريعة ومنظمة</p>

        {hasItems && (
          <div className="flex items-center justify-center gap-2 sm:gap-4 mt-6 max-w-md mx-auto">
            <button onClick={() => setStep(1)} className={pillCls(1)}>
              <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
              <span>منتجات السلة</span>
            </button>
            <ArrowLeft className="w-3.5 h-3.5 text-neutral-600 shrink-0" />
            <button onClick={() => setStep(2)} className={pillCls(2)}>
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span>بيانات التوصيل</span>
            </button>
            <ArrowLeft className="w-3.5 h-3.5 text-neutral-600 shrink-0" />
            <button onClick={checkout.goToPayment} className={pillCls(3)}>
              <CreditCard className="w-3.5 h-3.5 shrink-0" />
              <span>طريقة الدفع</span>
            </button>
          </div>
        )}
      </div>

      {!hasItems ? (
        <div className="py-16 text-center flex flex-col items-center gap-4 bg-[#171719] rounded-3xl border border-white/10 p-8">
          <ShoppingBag className="w-14 h-14 text-neutral-600" />
          <h2 className="text-xl font-bold text-white">سلة المشتريات فارغة</h2>
          <p className="text-neutral-400 text-xs sm:text-sm">أضف بعض القطع المميزة إلى السلة للبدء في طلبك</p>
          <button
            onClick={handleNavHome}
            className="px-6 py-2.5 rounded-full bg-[#d8f946] text-black font-bold text-xs sm:text-sm hover:bg-[#c2e438] transition-colors cursor-pointer"
          >
            استعرض التشكيلات
          </button>
        </div>
      ) : (
        <div className="bg-transparent sm:bg-[#171719] rounded-none sm:rounded-3xl border-0 sm:border sm:border-white/[0.08] p-0 sm:p-8 shadow-none sm:shadow-xl">
          {step === 1 && <CartItemsStep checkout={checkout} onSelectProduct={onSelectProduct} />}
          {step === 2 && <DeliveryStep checkout={checkout} />}
          {step === 3 && <PaymentStep checkout={checkout} />}
        </div>
      )}
    </div>
  );
};
