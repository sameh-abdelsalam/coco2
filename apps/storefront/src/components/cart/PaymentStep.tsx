import React, { useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, Smartphone, Tag, TicketPercent, Truck } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { formatEGP } from '../../coco/money';
import { OrderSummary } from './OrderSummary';
import type { Checkout } from './use-checkout';

const copyToClipboard = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};

/** Step 3: discount code, payment method and the final order. */
export const PaymentStep: React.FC<{ checkout: Checkout }> = ({ checkout }) => {
  const { showToast } = useToast();
  const { cart, payments, paymentMethod, busy, submitting } = checkout;
  const [couponInput, setCouponInput] = useState(cart?.coupon || '');
  if (!cart) return null;

  const couponProblem = cart.problems.coupon;
  // A valid code whose discount rounds to 0 is still applied: it shows as applied (and removable),
  // never as an empty box the customer keeps re-typing into.
  const couponApplied = cart.coupon !== '' && !couponProblem;
  const isWallet = paymentMethod !== undefined && !paymentMethod.payOnDelivery;
  const account = paymentMethod?.accounts?.[0] || '';
  const stepProblem = cart.problems.payment || cart.problems.plan || cart.problems.governorate || cart.problems.products;

  const optionCls = (selected: boolean) =>
    `p-4 rounded-2xl border text-right transition-all flex items-center justify-between cursor-pointer ${
      selected
        ? 'bg-(--coco-accent)/10 border-(--coco-accent) text-(--coco-text) shadow-md'
        : 'bg-(--coco-surface-2) border-(--coco-line) text-(--coco-text-2) hover:border-(--coco-line-strong)'
    }`;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between pb-3 border-b border-(--coco-line-soft)">
        <h2 className="text-base sm:text-lg font-bold text-(--coco-text)">طريقة الدفع وتأكيد الطلب</h2>
        <span className="text-xs text-(--coco-muted)">اختر طريقة الدفع وتطبيق الكوبون</span>
      </div>

      {/* Coupon Code Section */}
      <div className="p-4 rounded-2xl bg-(--coco-surface-2) border border-(--coco-line) space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold text-(--coco-accent)">
          <TicketPercent className="w-4 h-4" />
          <span>هل لديك كود خصم؟</span>
        </div>

        {couponApplied ? (
          <div className="flex items-center justify-between p-3 rounded-(--coco-radius) bg-(--coco-accent)/10 border border-(--coco-accent)/30 text-xs">
            <div className="flex items-center gap-2 text-(--coco-text)">
              <Tag className="w-4 h-4 text-(--coco-accent)" />
              <span>
                كود الخصم المطبق: <strong className="text-(--coco-accent) font-bold">{cart.coupon}</strong>
                {cart.totals.codeDiscount > 0 && <> (-{formatEGP(cart.totals.codeDiscount)})</>}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setCouponInput('');
                checkout.removeCoupon();
              }}
              disabled={busy}
              className="text-red-400 hover:text-red-300 underline font-semibold cursor-pointer"
            >
              إزالة الكود
            </button>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (couponInput.trim()) checkout.applyCoupon(couponInput);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              aria-label="كود الخصم"
              value={couponInput}
              onChange={(e) => setCouponInput(e.target.value)}
              placeholder="أدخل كود الخصم"
              className="flex-1 px-3 py-2 rounded-(--coco-radius) bg-(--coco-surface) border border-(--coco-line) text-(--coco-text) text-xs uppercase placeholder:normal-case placeholder:text-(--coco-faint) focus:outline-none focus:border-(--coco-accent)"
            />
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-(--coco-radius) bg-(--coco-accent) hover:bg-(--coco-accent-hover) text-(--coco-accent-ink) font-bold text-xs transition-colors shrink-0 cursor-pointer disabled:opacity-50"
            >
              تطبيق الكود
            </button>
          </form>
        )}

        {couponApplied && (
          <div className="p-2.5 rounded-(--coco-radius) text-xs flex items-center gap-2 bg-green-500/10 text-green-400 border border-green-500/20">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>تم تطبيق كود الخصم</span>
          </div>
        )}
        {couponProblem && cart.coupon !== '' && (
          <div className="p-2.5 rounded-(--coco-radius) text-xs flex items-center gap-2 bg-red-500/10 text-red-400 border border-red-500/20">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{couponProblem}</span>
          </div>
        )}
      </div>

      {/* Payment methods installed in the store */}
      <div className="grid grid-cols-1 gap-3">
        {payments.map((method) => {
          const selected = checkout.payment === method.id;
          const Icon = method.payOnDelivery ? Truck : Smartphone;
          return (
            <button key={method.id} type="button" onClick={() => checkout.choosePayment(method.id)} disabled={busy} className={optionCls(selected)}>
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-(--coco-radius) bg-(--coco-accent)/20 text-(--coco-accent) flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-xs sm:text-sm font-bold text-(--coco-text)">{method.payOnDelivery ? 'الدفع عند الاستلام' : `الدفع عن طريق ${method.name}`}</h4>
                  <span className="text-[11px] text-(--coco-muted)">
                    {method.payOnDelivery
                      ? 'الدفع للمندوب عند استلام الطلب'
                      : method.prepaidDiscount
                        ? `تحويل مباشر، مع خصم ${method.prepaidDiscount}% عند تحويل المبلغ كاملًا`
                        : 'تحويل مباشر على رقم المتجر'}
                  </span>
                </div>
              </div>
              {selected && <CheckCircle2 className="w-5 h-5 text-(--coco-accent)" />}
            </button>
          );
        })}
      </div>

      {/* Wallet transfer: full amount or a partial payment, then the account to transfer to */}
      {isWallet && (
        <div className="p-5 rounded-2xl bg-(--coco-surface-2) border border-(--coco-accent)/30 space-y-4">
          {checkout.depositEnabled && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button type="button" onClick={() => checkout.choosePlan('wallet')} disabled={busy} className={optionCls(checkout.plan === 'wallet')}>
                <span className="text-xs sm:text-sm font-bold text-(--coco-text)">تحويل المبلغ كاملًا</span>
                {checkout.plan === 'wallet' && <CheckCircle2 className="w-5 h-5 text-(--coco-accent)" />}
              </button>
              <button type="button" onClick={() => checkout.choosePlan('deposit')} disabled={busy} className={optionCls(checkout.plan === 'deposit')}>
                <span className="text-xs sm:text-sm font-bold text-(--coco-text)">الدفع الجزئي والباقي عند الاستلام</span>
                {checkout.plan === 'deposit' && <CheckCircle2 className="w-5 h-5 text-(--coco-accent)" />}
              </button>
            </div>
          )}

          {account && (
            <div className="flex items-center justify-between p-3.5 rounded-(--coco-radius) bg-(--coco-accent)/10 border border-(--coco-accent)/20">
              <div>
                <span className="text-[11px] text-(--coco-muted) block">رقم {paymentMethod!.name} للتحويل إليه:</span>
                <strong className="text-base font-mono text-(--coco-accent) tracking-wider">{account}</strong>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyToClipboard(account);
                  showToast(ok ? 'تم نسخ الرقم' : 'تعذر النسخ، انسخ الرقم يدويًا', ok ? 'success' : 'warning');
                }}
                className="px-3 py-1.5 rounded-lg bg-(--coco-accent) text-(--coco-accent-ink) font-bold text-xs cursor-pointer hover:bg-(--coco-accent-hover)"
              >
                نسخ الرقم
              </button>
            </div>
          )}

          <p className="text-[11px] text-(--coco-muted) leading-relaxed">بعد تأكيد الطلب يظهر المبلغ المطلوب تحويله وآخر موعد للتحويل، ثم تكتب رقم عملية التحويل في صفحة الطلب.</p>
        </div>
      )}

      <OrderSummary cart={cart} customer={`${checkout.form.fullName} (${checkout.form.phone})`} governorate={checkout.governorate} />

      {(checkout.submitError || stepProblem) && (
        <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs sm:text-sm font-semibold flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-5 h-5 shrink-0 text-red-400" />
            <span>{checkout.submitError || stepProblem}</span>
          </div>
          {checkout.submitError && (
            <button
              type="button"
              onClick={checkout.clearSubmitError}
              className="px-2.5 py-1 rounded-lg bg-(--coco-soft-2) text-(--coco-text) text-xs font-semibold hover:bg-(--coco-soft-3)"
            >
              تجاهل
            </button>
          )}
        </div>
      )}

      <div className="pt-3 border-t border-(--coco-line) flex flex-col sm:flex-row items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => checkout.setStep(2)}
          className="w-full sm:w-auto px-5 py-2.5 rounded-(--coco-radius) bg-(--coco-soft) hover:bg-(--coco-soft-2) text-(--coco-text-2) text-xs font-medium transition-colors cursor-pointer flex items-center justify-center gap-1.5"
        >
          <ArrowRight className="w-4 h-4" />
          <span>الرجوع لتعديل بيانات التوصيل</span>
        </button>

        <button
          type="button"
          onClick={checkout.submitOrder}
          disabled={submitting || busy}
          className="w-full sm:w-auto px-9 py-4 rounded-(--coco-radius) bg-(--coco-accent) hover:bg-(--coco-accent-hover) text-(--coco-accent-ink) font-extrabold text-sm sm:text-base shadow-xl shadow-(color:--coco-accent)/20 transition-all cursor-pointer disabled:opacity-50"
        >
          {submitting ? 'جاري إرسال الطلب...' : 'تأكيد وإتمام الطلب الآن'}
        </button>
      </div>
    </div>
  );
};
