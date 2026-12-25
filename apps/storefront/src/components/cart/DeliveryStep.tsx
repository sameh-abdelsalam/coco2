import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { OrderSummary } from './OrderSummary';
import { SearchSelect } from './SearchSelect';
import { FieldError, inputCls, primaryCls, StepActions, StepHead } from './checkout-ui';
import type { Checkout } from './use-checkout';

const Label: React.FC<{ htmlFor: string; children: React.ReactNode }> = ({ htmlFor, children }) => (
  <label htmlFor={htmlFor} className="text-sm font-medium text-(--coco-text-2) block mb-1.5">
    {children}
  </label>
);

/** Step 2: who receives the order and where. Every field is required. */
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
      <StepHead title="بيانات التوصيل" text="كل البيانات مطلوبة ليصل الطلب إلى العنوان الصحيح." />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <Label htmlFor="checkout-name">الاسم بالكامل</Label>
          <input
            id="checkout-name"
            type="text"
            autoComplete="name"
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? 'checkout-name-error' : undefined}
            value={form.fullName}
            onChange={(e) => form.setFullName(e.target.value)}
            placeholder="الاسم الأول واسم العائلة"
            className={`${inputCls} px-3`}
          />
          <FieldError id="checkout-name-error" message={errors.name} />
        </div>

        <div>
          <Label htmlFor="checkout-phone">رقم الموبايل (عليه واتساب لتأكيد الطلب)</Label>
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
            className={`${inputCls} px-3 text-right`}
          />
          <FieldError id="checkout-phone-error" message={errors.phone} />
        </div>

        <div className={checkout.governorateAreas.length > 0 ? '' : 'sm:col-span-2'}>
          <Label htmlFor="checkout-governorate">المحافظة</Label>
          <SearchSelect
            id="checkout-governorate"
            value={checkout.governorate}
            options={checkout.governorates}
            placeholder="اختر المحافظة"
            emptyText="لا يتوفر الشحن إلى محافظة بهذا الاسم"
            invalid={!!errors.governorate}
            onSelect={checkout.setGovernorate}
          />
          <FieldError id="checkout-governorate-error" message={errors.governorate || checkout.cart?.problems.governorate} />
        </div>

        {checkout.governorateAreas.length > 0 && (
          <div>
            <Label htmlFor="checkout-area">المنطقة</Label>
            <SearchSelect
              id="checkout-area"
              value={checkout.area}
              options={checkout.governorateAreas}
              placeholder="اختر المنطقة"
              emptyText="لا توجد منطقة بهذا الاسم"
              invalid={!!errors.area}
              onSelect={checkout.setArea}
            />
            <FieldError id="checkout-area-error" message={errors.area} />
          </div>
        )}

        <div className="sm:col-span-2">
          <Label htmlFor="checkout-address">العنوان بالتفصيل</Label>
          <input
            id="checkout-address"
            type="text"
            autoComplete="street-address"
            aria-invalid={!!errors.address}
            aria-describedby={errors.address ? 'checkout-address-error' : undefined}
            value={form.address}
            onChange={(e) => form.setAddress(e.target.value)}
            placeholder="مثال: شارع الطيران، عمارة 15، الدور الثالث"
            className={`${inputCls} px-3`}
          />
          <FieldError id="checkout-address-error" message={errors.address} />
        </div>
      </div>

      {checkout.cart && <OrderSummary cart={checkout.cart} />}

      <StepActions onBack={() => checkout.setStep(1)} backLabel="الرجوع إلى المنتجات">
        <button type="submit" className={primaryCls}>
          <span>متابعة إلى طريقة الدفع</span>
          <ArrowLeft className="w-4 h-4" />
        </button>
      </StepActions>
    </form>
  );
};
