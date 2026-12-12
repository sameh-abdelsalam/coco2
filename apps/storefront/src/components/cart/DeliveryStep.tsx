import React from 'react';
import { ArrowLeft, ArrowRight, Phone, User } from 'lucide-react';
import { SearchSelect } from './SearchSelect';
import type { Checkout } from './use-checkout';

const inputCls =
  'w-full py-2.5 rounded-(--coco-radius) bg-(--coco-surface-2) border border-(--coco-line) text-(--coco-text) text-xs sm:text-sm placeholder:text-(--coco-faint) focus:outline-none focus:border-(--coco-accent)';

const FieldError: React.FC<{ id: string; message?: string }> = ({ id, message }) =>
  message ? (
    <p id={id} role="alert" className="text-[11px] text-red-400 mt-1">
      {message}
    </p>
  ) : null;

/** Step 2: who receives the order and where. */
export const DeliveryStep: React.FC<{ checkout: Checkout }> = ({ checkout }) => {
  const { form, fieldErrors: errors } = checkout;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        checkout.goToPayment();
      }}
      noValidate
      className="flex flex-col gap-5"
    >
      <div className="flex items-center justify-between pb-3 border-b border-(--coco-line-soft)">
        <h2 className="text-base sm:text-lg font-bold text-(--coco-text)">بيانات التوصيل والشحن</h2>
        <span className="text-xs text-(--coco-muted)">حقول التوصيل المطلوبة</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="checkout-name" className="text-xs font-semibold text-(--coco-text-2) block mb-1.5">
            الاسم بالكامل <span className="text-red-400">*</span>
          </label>
          <div className="relative">
            <User className="w-4 h-4 text-(--coco-muted) absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              id="checkout-name"
              type="text"
              autoComplete="name"
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? 'checkout-name-error' : undefined}
              value={form.fullName}
              onChange={(e) => form.setFullName(e.target.value)}
              placeholder="اسمك الثلاثي"
              className={`${inputCls} pr-10 pl-3`}
            />
          </div>
          <FieldError id="checkout-name-error" message={errors.name} />
        </div>

        <div>
          <label htmlFor="checkout-phone" className="text-xs font-semibold text-(--coco-text-2) block mb-1.5">
            رقم الهاتف (الواتساب لتأكيد الشحن) <span className="text-red-400">*</span>
          </label>
          <div className="relative">
            <Phone className="w-4 h-4 text-(--coco-muted) absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              id="checkout-phone"
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              dir="ltr"
              aria-invalid={!!errors.phone}
              aria-describedby={errors.phone ? 'checkout-phone-error' : undefined}
              value={form.phone}
              onChange={(e) => form.setPhone(e.target.value)}
              placeholder="01xxxxxxxxx"
              className={`${inputCls} pr-10 pl-3`}
            />
          </div>
          <FieldError id="checkout-phone-error" message={errors.phone} />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="checkout-governorate" className="text-xs font-semibold text-(--coco-text-2) block mb-1.5">
            المحافظة <span className="text-red-400">*</span>
          </label>
          <SearchSelect
            id="checkout-governorate"
            value={checkout.governorate}
            options={checkout.governorates}
            placeholder="اكتب اسم المحافظة..."
            emptyText="لا توجد محافظة بهذا الاسم في قائمة الشحن المسجلة"
            onSelect={checkout.setGovernorate}
          />
          <FieldError id="checkout-governorate-error" message={errors.governorate || checkout.cart?.problems.governorate} />
        </div>

        {checkout.governorateAreas.length > 0 && (
          <div>
            <label htmlFor="checkout-area" className="text-xs font-semibold text-(--coco-text-2) block mb-1.5">
              المنطقة <span className="text-red-400">*</span>
            </label>
            <SearchSelect
              id="checkout-area"
              value={checkout.area}
              options={checkout.governorateAreas}
              placeholder="اكتب اسم المنطقة..."
              emptyText="لا توجد منطقة بهذا الاسم"
              onSelect={checkout.setArea}
            />
            <FieldError id="checkout-area-error" message={errors.area} />
          </div>
        )}

        <div className={checkout.governorateAreas.length > 0 ? 'sm:col-span-2' : ''}>
          <label htmlFor="checkout-address" className="text-xs font-semibold text-(--coco-text-2) block mb-1.5">
            العنوان بالتفصيل (المنطقة، الشارع، رقم المبنى) <span className="text-red-400">*</span>
          </label>
          <input
            id="checkout-address"
            type="text"
            autoComplete="street-address"
            aria-invalid={!!errors.address}
            aria-describedby={errors.address ? 'checkout-address-error' : undefined}
            value={form.address}
            onChange={(e) => form.setAddress(e.target.value)}
            placeholder="مثال: مدينة نصر - شارع الطيران - عمارة 15"
            className={`${inputCls} px-3`}
          />
          <FieldError id="checkout-address-error" message={errors.address} />
        </div>
      </div>

      <div className="pt-3 border-t border-(--coco-line) flex flex-col sm:flex-row items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => checkout.setStep(1)}
          className="w-full sm:w-auto px-5 py-2.5 rounded-(--coco-radius) bg-(--coco-soft) hover:bg-(--coco-soft-2) text-(--coco-text-2) text-xs font-medium transition-colors cursor-pointer flex items-center justify-center gap-1.5"
        >
          <ArrowRight className="w-4 h-4" />
          <span>الرجوع لمراجعة السلة</span>
        </button>

        <button
          type="submit"
          className="w-full sm:w-auto px-8 py-3.5 rounded-(--coco-radius) bg-(--coco-accent) hover:bg-(--coco-accent-hover) text-(--coco-accent-ink) font-extrabold text-xs sm:text-sm transition-all shadow-lg cursor-pointer flex items-center justify-center gap-2"
        >
          <span>متابعة إلى طريقة الدفع</span>
          <ArrowLeft className="w-4 h-4" />
        </button>
      </div>
    </form>
  );
};
