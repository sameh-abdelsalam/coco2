import { countWords } from '@/lib/count-words';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { Card } from '@/components/ui/card';
import { Collapse } from '@/components/ui/collapse';
import { cn } from 'cn';
import { Chips, Field, FieldError, decimalDigits, inputCls, type FieldErrors } from '@/components/common/form';
import { latinDigits } from '@/lib/csv';
import { CURRENCY, formatMoney } from '@/lib/money';
import { OrderMoneyPanel } from './OrderMoneyPanel';
import type { FullOrder } from '@/types';
import type { OrderPayment } from './use-order-payment';
import { CouponSelect } from '@/components/common/CouponSelect';
import { usePayGateway } from '@/lib/api/pay-gateway-api';
import { Calculator, CheckCheck, CreditCard, Smartphone, Truck } from 'lucide-react';

/** Steps 3 to 5 of the create-order page: payment, shipping, how the order starts, and the totals. */
export function OrderPaymentSteps({ p, existing, errors }: { p: OrderPayment; existing?: FullOrder; errors: FieldErrors }) {
  const gateway = usePayGateway();
  return (
    <>
      <Card icon={CreditCard} title="الدفع" description={existing ? 'مبالغ الطلب تُسجَّل وتتغير من صفحة الطلب فقط.' : 'طرق الدفع التي ثبّتها في إدارة الدفع.'}>
        {existing ? (
          <OrderMoneyPanel order={existing} compact />
        ) : (
          <>
            <Chips label="كيف يدفع العميل؟" options={p.payApps.map((a) => ({ id: a.id, label: a.name }))} value={p.method} onChange={p.setMethod} />
            <FieldError message={errors.method} />
            {!p.isWallet && <p className="text-[11px] text-[var(--c-text-2)]">للدفع الجزئي اختر طريقة دفع بالتحويل، ثم «دفع جزئي، والباقي عند الاستلام».</p>}
            <Collapse open={p.isWallet} innerClassName="space-y-3 pt-3">
              {p.accounts.length > 0 && <p className="text-[11px] text-[var(--c-text-2)]">يحوّل العميل على: {p.accounts.join('، ')}</p>}
              <Chips
                label="ماذا يحوّل العميل؟"
                options={[
                  { id: 'wallet', label: 'المبلغ كاملًا' },
                  { id: 'deposit', label: 'دفع جزئي، والباقي عند الاستلام' },
                ]}
                value={p.plan}
                onChange={(v) => p.setPlan(v as 'wallet' | 'deposit')}
              />
              <Collapse open={p.plan === 'deposit'} innerClassName="pt-1">
                <Field label="مبلغ الدفع الجزئي" hint={`المقترح من الإعدادات: ${formatMoney(p.depositSuggested)}`} error={errors.deposit} className="max-w-xs">
                  <div className="relative">
                    <input
                      value={p.deposit}
                      onChange={(e) => p.setDeposit(decimalDigits(e.target.value))}
                      placeholder={String(p.depositSuggested)}
                      inputMode="decimal"
                      className={cn(inputCls, 'pl-12')}
                    />
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[var(--c-text-2)]">{CURRENCY}</span>
                  </div>
                </Field>
              </Collapse>
              <PayGatewayNote />
              {p.prepaidRequired > 0 ? (
                <>
                  <Chips
                    label={`هل وصل تحويل ${formatMoney(p.prepaidRequired)}؟`}
                    options={[
                      { id: 'no', label: gateway.connected ? 'لم يصل بعد، وسيُطابق تلقائيًا عند وصوله' : 'لم يصل بعد' },
                      { id: 'yes', label: 'وصل، ويُكتب رقم العملية يدويًا' },
                    ]}
                    value={p.arrived ? 'yes' : 'no'}
                    onChange={(v) => p.setArrived(v === 'yes')}
                  />
                  <Collapse open={p.arrived} innerClassName="pt-1">
                    <Field label="رقم العملية" error={errors.reference} className="max-w-xs">
                      <input value={p.reference} onChange={(e) => p.setReference(latinDigits(e.target.value))} dir="ltr" className={inputCls} />
                    </Field>
                  </Collapse>
                  <Collapse open={!p.arrived} innerClassName="pt-1">
                    <p className="text-[11px] text-[var(--c-muted)]">
                      الطلب لا يُجهَّز قبل وصول التحويل. مهلة التحويل {countWords(p.transferTimeoutMinutes, 'minute')} حسب إعدادات هذه الطريقة في إدارة الدفع. إذا لم يصل خلالها يظهر
                      «فشل التحويل» مع خطوات واضحة.
                    </p>
                  </Collapse>
                </>
              ) : (
                <p className="text-[11px] text-[var(--c-muted)]">أضف المنتجات أولًا ليظهر المبلغ المطلوب تحويله.</p>
              )}
            </Collapse>
          </>
        )}
      </Card>

      <Card icon={Truck} title="الشحن" description="شركات الشحن التي ثبّتها في إدارة الشحن، بأسعارها لكل محافظة.">
        {!existing && <Chips label="مع من يُشحن الطلب؟" options={p.shipApps.map((a) => ({ id: a.id, label: a.name }))} value={p.carrier} onChange={p.setCarrier} />}
        {existing && <p className="text-xs text-[var(--c-text-2)]">يُغيَّر المسؤول عن الشحنة من صفحة الطلب. الحالي: {existing.carrierLabel}</p>}
        <FieldError message={errors.carrier} />
        <Field label="سعر الشحن للعميل" className="max-w-xs" error={errors.shipping}>
          <div className="relative">
            <input
              value={p.shipping}
              onChange={(e) => p.setShipping(decimalDigits(e.target.value))}
              inputMode="decimal"
              placeholder={String(p.shippingFee)}
              className={cn(inputCls, 'pl-12')}
            />
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[var(--c-text-2)]">{CURRENCY}</span>
          </div>
          <span className="text-[11px] text-[var(--c-muted)]">
            {p.shippingSource.isFree
              ? 'شحن مجاني حسب سياسة الشحن.'
              : p.shippingSource.fromApp
                ? `من أسعار ${p.shippingSource.appName} للمحافظة.`
                : p.shippingSource.missing
                  ? 'لا يوجد سعر لهذه المحافظة في إدارة الشحن.'
                  : ''}
            {!existing && p.shippingEdited && (
              <button type="button" onClick={p.resetShipping} className="mr-1 font-bold text-[var(--c-brand)] cursor-pointer">
                رجوع للسعر المحسوب
              </button>
            )}
          </span>
        </Field>
      </Card>

      {!existing && (
        <Card icon={CheckCheck} title="تأكيد الطلب" description="هل أكد العميل الطلب بالفعل؟">
          <Chips
            label="حالة الطلب عند الحفظ"
            options={[
              { id: 'new', label: 'جديد، يمر بالتأكيد (واتساب أو اتصال)' },
              { id: 'confirmed', label: 'أكد العميل الطلب الآن' },
            ]}
            value={p.startConfirmed ? 'confirmed' : 'new'}
            onChange={(v) => p.setStartConfirmed(v === 'confirmed')}
          />
          {p.startConfirmed && p.isWallet && !p.arrived && <p className="text-[11px] text-amber-700">الطلب ينتظر التحويل أولًا، ثم يبدأ تأكيده.</p>}
        </Card>
      )}

      <Card icon={Calculator} title="حساب الطلب" description="راجع الحساب قبل الحفظ.">
        {existing ? (
          existing.discountCode && <p className="text-xs text-[var(--c-text-2)]">استُخدم الكوبون {existing.discountCode} في هذا الطلب.</p>
        ) : (
          <div className="space-y-1.5">
            <CouponSelect
              label="كوبون الخصم (اختياري)"
              value={p.activeCodes.find((d) => d.code === p.discountCode)?.id ?? ''}
              onChange={(id) => p.setDiscountCode(p.activeCodes.find((d) => d.id === id)?.code ?? '')}
            />
            <FieldError message={p.couponError ?? errors.coupon} />
          </div>
        )}
        <dl className="rounded-container border border-[var(--c-line)] divide-y divide-[var(--c-line)] text-sm">
          {[
            { label: 'المنتجات', value: p.productsTotal, show: true },
            { label: p.discountCode ? `كوبون ${p.discountCode}` : 'كوبون الخصم', value: -p.codeDiscount, show: p.codeDiscount > 0 },
            { label: 'خصم الدفع المقدم', value: -p.discount, show: p.discount > 0 },
            { label: 'الشحن', value: p.shippingFee, show: true },
            { label: 'مستحق من مرتجع سابق', value: p.carried, show: p.carried > 0 },
            { label: 'رسوم الدفع عند الاستلام', value: p.codFee, show: p.codFee > 0 },
            { label: 'رسوم طريقة الدفع', value: p.extraFee, show: p.extraFee > 0 },
            { label: 'الإجمالي', value: p.total, show: true, strong: true },
            {
              label: existing ? 'المدفوع' : p.plan === 'deposit' ? 'الدفع الجزئي' : 'يُحوَّل مقدمًا',
              value: existing ? (existing.paidAmount ?? 0) : p.prepaidRequired,
              show: existing ? true : p.isWallet,
            },
          ]
            .filter((r) => r.show)
            .map((row) => (
              <div key={row.label} className="flex items-center justify-between px-3 py-2.5">
                <dt className={cn('text-[var(--c-text-2)]', row.strong && 'font-bold text-[var(--c-text)]')}>{row.label}</dt>
                <dd className={cn('font-bold text-[var(--c-text)] inline-flex items-center gap-2', row.strong && 'text-base')}>
                  {/* The total is being updated after a change (it stays on screen meanwhile). */}
                  {row.strong && p.quotePending && <DotsSpinner />}
                  {formatMoney(row.value)}
                </dd>
              </div>
            ))}
          <div className="flex items-center justify-between px-3 py-3 bg-[var(--c-brand-soft)] rounded-b-container">
            <dt className="font-bold text-[var(--c-brand)]">يحصّله المندوب عند الاستلام</dt>
            <dd className="font-bold text-lg text-[var(--c-brand)]">{formatMoney(p.dueOnDelivery)}</dd>
          </div>
        </dl>
        {!existing && p.quoteFailed && <p className="text-[11px] text-amber-700">تعذّر تحديث حساب الطلب الآن. يُحسب الطلب من جديد عند الحفظ.</p>}
      </Card>
    </>
  );
}

/**
 * Whether the CoCo Pay app is connected (owner, 2026-11-26), and what that means for this order:
 * connected, the transfer is matched and the payment confirmed automatically; not connected, it is
 * confirmed by hand when it arrives.
 */
function PayGatewayNote() {
  const { connected } = usePayGateway();
  return (
    <div className={cn('rounded-container border p-3 text-xs space-y-1', connected ? 'border-[var(--c-brand)]/40 bg-[var(--c-brand-soft)]' : 'border-amber-300 bg-amber-50')}>
      <div className="flex items-center gap-2 font-bold text-[var(--c-text)]">
        <Smartphone size={15} className={connected ? 'text-[var(--c-brand)]' : 'text-amber-600'} />
        {connected ? 'تطبيق CoCo Pay متصل' : 'تطبيق CoCo Pay غير متصل'}
      </div>
      <p className="text-[var(--c-text-2)]">
        {connected
          ? 'يكتب العميل آخر 4 أرقام من رقم موبايله أو من رقم العملية في صفحة الدفع، ويقرأ التطبيق رسالة الاستلام، فيتأكد الدفع تلقائيًا.'
          : 'لن يتأكد التحويل تلقائيًا. افتح تطبيق CoCo Pay على هاتف المحفظة، أو أكّد التحويل يدويًا عند وصوله.'}
      </p>
    </div>
  );
}
