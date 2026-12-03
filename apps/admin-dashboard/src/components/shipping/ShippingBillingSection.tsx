import { cn } from 'cn';
import { Receipt } from 'lucide-react';
import { Collapse } from '@/components/ui/collapse';
import { Switch } from '@/components/ui/switch';
import { formatMoney } from '@/lib/money';
import { Chips, Field, FieldError, decimalDigits, inputCls, integerDigits, type FieldErrors } from '@/components/common/form';
import { MoneyInput, useNumberText } from '@/components/shipping/ShippingPolicies';
import { CarrierAccountPanel } from '@/components/shipping/CarrierAccountPanel';
import { BILLING_MODES, PAY_METHODS, PAY_TIMINGS, SETTLEMENTS } from '@/lib/carrier-billing';
import type { BillingMode, CarrierFees, ShippingBilling } from '@/lib/integrations-store';

const PICKUP: { id: CarrierFees['pickupMode']; label: string; hint: string }[] = [
  { id: 'none', label: 'لا تأخذ رسومًا', hint: '' },
  { id: 'per_visit', label: 'مبلغ ثابت عن كل زيارة', hint: 'يُدفع مرة واحدة عن كل زيارة للمندوب مهما كان عدد الشحنات، ولا يُحسب على طلب بعينه.' },
  { id: 'per_shipment', label: 'مبلغ عن كل شحنة', hint: 'يُضاف إلى تكلفة كل شحنة يستلمها المندوب.' },
];

/**
 * How the store pays this shipping company and the company's own fees (owner, 2026-11-28). The
 * mode and its settings are part of the page's draft and saved with it; the account itself
 * (balance, amount owed, movements) is shown from the saved company by CarrierAccountPanel.
 */
export function ShippingBillingSection({
  appId,
  billing,
  fees,
  errors,
  onBilling,
  onFees,
}: {
  appId: string;
  billing: ShippingBilling;
  fees: CarrierFees;
  errors: FieldErrors;
  onBilling: (v: ShippingBilling) => void;
  onFees: (v: CarrierFees) => void;
}) {
  const set = (patch: Partial<ShippingBilling>) => onBilling({ ...billing, ...patch });
  const pickup = PICKUP.find((p) => p.id === fees.pickupMode);
  // Collection fees are on while either part is set (0 counts: the switch was turned on).
  const collecting = fees.collectionPercent !== undefined || fees.collectionFixed !== undefined;
  // The typed text is kept so "2." or "1.5" can be written, Arabic-Indic digits included.
  const [percentText, setPercentText] = useNumberText(fees.collectionPercent || undefined);
  const exampleFee = Math.round(((1000 * (fees.collectionPercent ?? 0)) / 100 + (fees.collectionFixed ?? 0)) * 100) / 100;
  return (
    <section className="motion-enter bg-white rounded-surface border border-[#DEE0ED] shadow-xs p-4 sm:p-5 space-y-5">
      <header className="flex items-start gap-3">
        <span className="w-9 h-9 shrink-0 rounded-icon bg-[#252943] flex items-center justify-center">
          <Receipt className="w-4 h-4 text-[#C9E825]" aria-hidden="true" />
        </span>
        <div>
          <h2 className="text-sm sm:text-base text-[#252943]">المحاسبة مع الشركة</h2>
          <p className="text-xs text-[#252943] mt-0.5">طريقة الدفع لشركة الشحن ورسومها. أسعار الشحن والإرجاع والاستبدال في قسم الأسعار.</p>
        </div>
      </header>

      <div className="space-y-2">
        <span className="block text-xs text-[#252943]">كيف تدفع للشركة سعر الشحن؟</span>
        <div role="radiogroup" aria-label="طريقة الدفع لشركة الشحن" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
          {BILLING_MODES.map((m) => {
            const on = billing.mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => set({ mode: m.id as BillingMode })}
                className={cn(
                  'motion-micro motion-press text-right rounded-container border p-3 cursor-pointer',
                  on ? 'bg-[#F1F2F8] border-[#C9E825]' : 'bg-white border-[#33A4FA]',
                )}
              >
                <span className={cn('flex items-center gap-2 text-sm', on ? 'text-[#252943]' : 'text-[#252943]')}>
                  <span className={cn('w-3.5 h-3.5 rounded-full border-2 shrink-0', on ? 'border-[#C9E825] bg-[#F1F2F8]' : 'border-[#33A4FA]')} />
                  {m.label}
                </span>
                <span className="block text-xs text-[#252943] mt-1 leading-relaxed">{m.hint}</span>
              </button>
            );
          })}
        </div>
      </div>

      <ModeSettings billing={billing} errors={errors} set={set} />

      <CarrierAccountPanel appId={appId} draft={billing} />

      {/* The company's two extra fees, each in its own card with what it means (owner, 2026-12-01). */}
      <div className="rounded-container border border-[#DEE0ED] bg-[#FFFFFF] p-3 space-y-2">
        <div>
          <span className="block text-xs font-bold text-[#252943]">رسوم استلام الشحنات من المتجر</span>
          <span className="block text-[11px] text-[#252943] mt-0.5">بعض الشركات تأخذ مبلغًا عندما يأتي مندوبها إلى المتجر ليأخذ الشحنات.</span>
        </div>
        <Chips label="هل تأخذ الشركة هذه الرسوم؟" options={PICKUP} value={fees.pickupMode} onChange={(v) => onFees({ ...fees, pickupMode: v as CarrierFees['pickupMode'] })} />
        {pickup?.hint && <p className="text-xs text-[#252943]">{pickup.hint}</p>}
        <Collapse open={fees.pickupMode !== 'none'} innerClassName="pt-1">
          <MoneyInput className="max-w-[12rem]" value={fees.pickupFee} onChange={(v) => onFees({ ...fees, pickupFee: v })} label="رسوم الاستلام" />
        </Collapse>
      </div>

      <div className="rounded-container border border-[#DEE0ED] bg-[#FFFFFF] p-3 space-y-2">
        <Switch
          checked={collecting}
          onChange={(on) => onFees({ ...fees, collectionPercent: on ? (fees.collectionPercent ?? 0) : undefined, collectionFixed: on ? (fees.collectionFixed ?? 0) : undefined })}
          label="رسوم تحصيل المبلغ من العميل"
          description="في الدفع عند الاستلام يحصّل المندوب المبلغ من العميل، وتأخذ الشركة منه رسومها قبل أن تحوّل لك الباقي: نسبة من المبلغ، أو مبلغ ثابت لكل طلب، أو الاثنان معًا."
        />
        <Collapse open={collecting} innerClassName="pt-2 space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="نسبة من المبلغ المحصّل">
              <div className="relative">
                <input
                  value={percentText}
                  onChange={(e) => {
                    let v = decimalDigits(e.target.value);
                    if (Number(v) > 100) v = '100';
                    setPercentText(v);
                    onFees({ ...fees, collectionPercent: v === '' || v === '.' ? 0 : Number(v) });
                  }}
                  inputMode="decimal"
                  placeholder="0"
                  aria-label="نسبة رسوم التحصيل"
                  className={`${inputCls} pl-10`}
                />
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#252943]">%</span>
              </div>
            </Field>
            <Field label="مبلغ ثابت لكل طلب">
              <MoneyInput value={fees.collectionFixed || undefined} onChange={(v) => onFees({ ...fees, collectionFixed: v ?? 0 })} label="رسوم التحصيل لكل طلب" />
            </Field>
          </div>
          <p className="text-xs text-[#252943]">
            مثال: طلب حسابه 1,000 ج.م تأخذ الشركة منه {formatMoney(exampleFee)} وتحوّل لك {formatMoney(1000 - exampleFee)}.
          </p>
        </Collapse>
      </div>
    </section>
  );
}

/** The settings each mode needs, right under the mode cards. */
function ModeSettings({ billing, errors, set }: { billing: ShippingBilling; errors: FieldErrors; set: (patch: Partial<ShippingBilling>) => void }) {
  if (billing.mode === 'deduct')
    return (
      <div className="space-y-2">
        <Chips
          label="متى تحوّل الشركة المبالغ إليك؟"
          options={SETTLEMENTS}
          value={billing.settlement ?? ''}
          onChange={(v) => set({ settlement: v as ShippingBilling['settlement'] })}
        />
        <Collapse open={billing.settlement === 'every_days'} innerClassName="pt-1">
          <Field label="كل كم يوم؟" error={errors.settleDays} className="max-w-[12rem]">
            <input
              value={billing.settleDays === undefined ? '' : String(billing.settleDays)}
              onChange={(e) => set({ settleDays: integerDigits(e.target.value) === '' ? undefined : Number(integerDigits(e.target.value)) })}
              inputMode="numeric"
              placeholder="3"
              className={inputCls}
            />
          </Field>
        </Collapse>
        <p className="text-xs text-[#252943]">تسجّل كل تحويل يصلك في صفحة التحصيلات، وتظهر فيها الرسوم المتوقع خصمها من كل طلب.</p>
      </div>
    );
  if (billing.mode === 'per_shipment') {
    const timing = PAY_TIMINGS.find((t) => t.id === billing.payTiming);
    return (
      <div className="space-y-3">
        <div>
          <Chips label="كيف تدفع للشركة؟" options={PAY_METHODS} value={billing.payMethod ?? ''} onChange={(v) => set({ payMethod: v as ShippingBilling['payMethod'] })} />
          <FieldError message={errors.payMethod} />
        </div>
        <div>
          <Chips
            label="متى تدفع للشركة سعر كل شحنة؟"
            options={PAY_TIMINGS}
            value={billing.payTiming ?? ''}
            onChange={(v) => set({ payTiming: v as ShippingBilling['payTiming'] })}
          />
          {timing && <p className="text-xs text-[#252943] mt-1">{timing.hint}</p>}
          <FieldError message={errors.payTiming} />
        </div>
      </div>
    );
  }
  if (billing.mode === 'prepaid' || billing.mode === 'deposit')
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
        {billing.mode === 'deposit' && (
          <Field label="مبلغ التأمين المتفق عليه" hint="المبلغ الذي تحتفظ به الشركة دائمًا. يظهر لك ما ينقصه بعد كل خصم." error={errors.depositAmount}>
            <MoneyInput value={billing.depositAmount} onChange={(v) => set({ depositAmount: v })} label="مبلغ التأمين" />
          </Field>
        )}
        <Field label="تنبيه عندما يقل الرصيد عن" hint="يظهر التنبيه هنا وفي صفحة التحصيلات.">
          <MoneyInput value={billing.lowBalanceAt} onChange={(v) => set({ lowBalanceAt: v })} label="حد التنبيه" />
        </Field>
      </div>
    );
  return <p className="text-xs text-[#252943] max-w-2xl">يُضاف سعر كل شحنة إلى المبلغ المستحق للشركة، وتسجّل السداد عندما تدفع في نهاية الشهر.</p>;
}
