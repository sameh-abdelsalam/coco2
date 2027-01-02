import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Smartphone, TicketPercent, Truck } from 'lucide-react';
import { formatEGP } from '../../coco/money';
import type { ApiPaymentMethod, PayOption } from '../../coco/types';
import { OrderSummary } from './OrderSummary';
import { inputCls, primaryCls, StepActions, StepHead } from './checkout-ui';
import type { Checkout } from './use-checkout';

const boxCls = 'p-4 rounded-(--coco-radius) bg-(--coco-surface-2) border border-(--coco-line)';
const textBtn = 'min-h-10 text-sm font-medium text-(--coco-accent) hover:underline cursor-pointer shrink-0 disabled:opacity-50';

const methodText = (m: ApiPaymentMethod) =>
  m.payOnDelivery ? 'الدفع للمندوب عند استلام الطلب' : 'تحويل مباشر إلى المتجر قبل الشحن';

const OPTION_TITLE: Record<PayOption['id'], string> = { wallet: 'دفع الطلب كله', shipping: 'دفع مصاريف الشحن فقط', deposit: 'دفع عربون' };

/** What is paid now, what is left for delivery, and what the customer gains by it. */
const optionText = (o: PayOption) => {
  const gain = [o.discount ? `خصم ${formatEGP(o.discount)}` : '', o.freeShipping ? 'شحن مجاني' : ''].filter(Boolean).join(' و');
  const pay = `تحويل ${formatEGP(o.payNow)} الآن، ${o.payOnDelivery > 0 ? `و${formatEGP(o.payOnDelivery)} عند الاستلام` : 'ولا شيء عند الاستلام'}`;
  return gain ? `${pay}. ${gain}` : pay;
};

const Option: React.FC<{ selected: boolean; disabled: boolean; onClick: () => void; title: string; text?: string; icon?: React.ReactNode }> = ({
  selected,
  disabled,
  onClick,
  title,
  text,
  icon,
}) => (
  <button
    type="button"
    aria-pressed={selected}
    onClick={onClick}
    disabled={disabled}
    className={`w-full min-h-14 p-4 rounded-(--coco-radius) border text-right transition-colors flex items-center gap-3 cursor-pointer ${
      selected ? 'bg-(--coco-accent)/10 border-(--coco-accent)' : 'bg-(--coco-surface-2) border-(--coco-line) hover:border-(--coco-line-strong)'
    }`}
  >
    {icon}
    <span className="flex-1 min-w-0">
      <span className="block text-sm font-medium text-(--coco-text)">{title}</span>
      {text && <span className="block text-xs text-(--coco-muted) mt-0.5">{text}</span>}
    </span>
    <CheckCircle2 className={`w-5 h-5 shrink-0 text-(--coco-accent) ${selected ? '' : 'invisible'}`} />
  </button>
);

/** Asked only when the customer has a code; one that is applied always shows. */
const Coupon: React.FC<{ checkout: Checkout }> = ({ checkout }) => {
  const { cart, busy } = checkout;
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState(cart?.coupon || '');
  if (!cart) return null;
  const problem = cart.coupon !== '' ? cart.problems.coupon : '';
  // A valid code whose discount rounds to 0 is still applied: it shows as applied (and removable),
  // never as an empty box the customer keeps re-typing into.
  if (cart.coupon !== '' && !problem)
    return (
      <div className={`${boxCls} flex items-center justify-between gap-3 text-sm text-(--coco-text)`}>
        <span className="flex items-center gap-2">
          <TicketPercent className="w-4 h-4 text-(--coco-accent)" />
          تم تطبيق كود الخصم {cart.coupon}
          {cart.totals.codeDiscount > 0 && ` (-${formatEGP(cart.totals.codeDiscount)})`}
        </span>
        <button
          type="button"
          onClick={() => {
            setCode('');
            checkout.removeCoupon();
          }}
          disabled={busy}
          className={textBtn}
        >
          إزالة
        </button>
      </div>
    );
  if (!open && !problem)
    return (
      <button type="button" onClick={() => setOpen(true)} className={`${textBtn} self-start flex items-center gap-2`}>
        <TicketPercent className="w-4 h-4" />
        إضافة كود خصم
      </button>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (code.trim()) checkout.applyCoupon(code);
      }}
      className={boxCls}
    >
      <label htmlFor="checkout-coupon" className="text-sm font-medium text-(--coco-text-2) block mb-1.5">
        كود الخصم
      </label>
      <div className="flex gap-2">
        <input
          id="checkout-coupon"
          type="text"
          autoComplete="off"
          autoFocus={open}
          aria-invalid={!!problem}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className={`${inputCls} px-3 uppercase`}
        />
        <button
          type="submit"
          disabled={busy}
          className="min-h-12 px-5 rounded-(--coco-radius) bg-(--coco-soft-2) hover:bg-(--coco-soft-3) text-(--coco-text) text-sm font-medium cursor-pointer shrink-0 disabled:opacity-50"
        >
          تطبيق
        </button>
      </div>
      {problem && (
        <p role="alert" className="text-xs text-(--coco-danger) mt-1.5">
          {problem}
        </p>
      )}
    </form>
  );
};

/** Step 3: payment method, discount code, a last look and the order. */
export const PaymentStep: React.FC<{ checkout: Checkout }> = ({ checkout }) => {
  const { cart, payments, paymentMethod, busy, submitting, form } = checkout;
  if (!cart) return null;
  const isWallet = paymentMethod !== undefined && !paymentMethod.payOnDelivery;
  const problem = checkout.submitError || cart.problems.payment || cart.problems.plan || cart.problems.governorate || cart.problems.products;

  return (
    <div className="flex flex-col gap-5">
      <StepHead title="طريقة الدفع" text="اختر طريقة الدفع، ثم راجع الطلب وأكده." />

      <div className="grid gap-3">
        {payments.map((m) => (
          <Option
            key={m.id}
            selected={checkout.payment === m.id}
            disabled={busy}
            onClick={() => checkout.choosePayment(m.id)}
            title={m.payOnDelivery ? 'الدفع عند الاستلام' : `الدفع عن طريق ${m.name}`}
            text={methodText(m)}
            icon={m.payOnDelivery ? <Truck className="w-5 h-5 shrink-0 text-(--coco-accent)" /> : <Smartphone className="w-5 h-5 shrink-0 text-(--coco-accent)" />}
          />
        ))}
      </div>

      {checkout.payOptions.length > 1 && (
        <div role="group" aria-label="المبلغ المطلوب تحويله الآن" className="grid gap-3">
          {checkout.payOptions.map((o) => (
            <Option key={o.id} selected={checkout.plan === o.id} disabled={busy} onClick={() => checkout.choosePlan(o.id)} title={OPTION_TITLE[o.id]} text={optionText(o)} />
          ))}
        </div>
      )}
      {isWallet && <p className="text-sm text-(--coco-muted)">بعد تأكيد الطلب تظهر صفحة الدفع، وفيها المبلغ المطلوب ورقم التحويل وآخر موعد له.</p>}

      <Coupon checkout={checkout} />

      <div className={`${boxCls} flex items-start justify-between gap-3 text-sm`}>
        <div className="min-w-0 text-(--coco-text-2)">
          <span className="block font-medium text-(--coco-text)">التوصيل إلى {form.fullName}</span>
          <span dir="ltr" className="block text-right mt-1">
            {form.phone}
          </span>
          <span className="block mt-1">{[checkout.governorate, checkout.area, form.address].filter(Boolean).join('، ')}</span>
        </div>
        <button type="button" onClick={() => checkout.setStep(2)} className={textBtn}>
          تعديل
        </button>
      </div>

      <OrderSummary cart={cart} />

      {problem && (
        <div role="alert" className="p-4 rounded-(--coco-radius) bg-red-500/10 border border-red-500/30 text-(--coco-danger) text-sm font-medium flex items-center gap-2.5">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{problem}</span>
        </div>
      )}

      <StepActions onBack={() => checkout.setStep(2)} backLabel="الرجوع إلى بيانات التوصيل">
        <button type="button" onClick={checkout.submitOrder} disabled={submitting || busy} className={primaryCls}>
          {submitting ? 'جارٍ إرسال الطلب...' : isWallet ? 'تأكيد الطلب والمتابعة إلى الدفع' : 'تأكيد الطلب'}
        </button>
      </StepActions>
    </div>
  );
};
