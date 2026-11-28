import { cn } from 'cn';
import { Collapse } from '@/components/ui/collapse';
import { Chips, Field, FieldError, inputCls, integerDigits, type FieldErrors } from '@/components/common/form';
import { MoneyInput } from '@/components/shipping/ShippingPolicies';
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
  return (
    <section className="motion-enter bg-white rounded-surface border border-[#C8C8C8] shadow-xs p-4 sm:p-5 space-y-5">
      <header>
        <h2 className="text-sm sm:text-base text-[#333333]">المحاسبة مع الشركة</h2>
        <p className="text-xs text-[#555555] mt-0.5">طريقة الدفع لشركة الشحن ورسومها. أسعار الشحن والإرجاع والاستبدال في قسم الأسعار.</p>
      </header>

      <div className="space-y-2">
        <span className="block text-xs text-[#333333]">كيف تدفع للشركة سعر الشحن؟</span>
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
                  on ? 'bg-[#EAF7F0] border-[#0F9D58]' : 'bg-white border-[#A8A8A8]',
                )}
              >
                <span className={cn('flex items-center gap-2 text-sm', on ? 'text-[#0B5E3B]' : 'text-[#333333]')}>
                  <span className={cn('w-3.5 h-3.5 rounded-full border-2 shrink-0', on ? 'border-[#0F9D58] bg-[#0F9D58]' : 'border-[#A8A8A8]')} />
                  {m.label}
                </span>
                <span className="block text-xs text-[#555555] mt-1 leading-relaxed">{m.hint}</span>
              </button>
            );
          })}
        </div>
      </div>

      <ModeSettings billing={billing} errors={errors} set={set} />

      <CarrierAccountPanel appId={appId} draft={billing} />

      <div className="space-y-2 max-w-2xl border-t border-[#C8C8C8] pt-4">
        <Chips
          label="هل تأخذ الشركة رسومًا عندما يستلم مندوبها الشحنات من متجرك؟"
          options={PICKUP}
          value={fees.pickupMode}
          onChange={(v) => onFees({ ...fees, pickupMode: v as CarrierFees['pickupMode'] })}
        />
        {pickup?.hint && <p className="text-xs text-[#737373]">{pickup.hint}</p>}
        <Collapse open={fees.pickupMode !== 'none'} innerClassName="pt-1">
          <MoneyInput className="max-w-[12rem]" value={fees.pickupFee} onChange={(v) => onFees({ ...fees, pickupFee: v })} label="رسوم الاستلام" />
        </Collapse>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
        <Field label="رسوم التحصيل: نسبة من المبلغ" hint="ما تأخذه الشركة من المبلغ الذي تحصّله من العميل عند التوصيل.">
          <div className="relative">
            <input
              value={fees.collectionPercent === undefined ? '' : String(fees.collectionPercent)}
              onChange={(e) => {
                const v = e.target.value.replace(/[^\d.]/g, '');
                onFees({ ...fees, collectionPercent: v === '' ? undefined : Math.min(Number(v), 100) });
              }}
              inputMode="decimal"
              placeholder="0"
              aria-label="نسبة رسوم التحصيل"
              className={`${inputCls} pl-10`}
            />
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#555555]">%</span>
          </div>
        </Field>
        <Field label="رسوم التحصيل: مبلغ ثابت لكل طلب" hint="يُضاف إلى النسبة إن وُجدت.">
          <MoneyInput value={fees.collectionFixed} onChange={(v) => onFees({ ...fees, collectionFixed: v })} label="رسوم التحصيل لكل طلب" />
        </Field>
      </div>
    </section>
  );
}

/** The settings each mode needs, right under the mode cards. */
function ModeSettings({ billing, errors, set }: { billing: ShippingBilling; errors: FieldErrors; set: (patch: Partial<ShippingBilling>) => void }) {
  if (billing.mode === 'deduct')
    return (
      <div className="space-y-2 max-w-2xl">
        <Chips label="متى تحوّل الشركة المبالغ إليك؟" options={SETTLEMENTS} value={billing.settlement ?? ''} onChange={(v) => set({ settlement: v as ShippingBilling['settlement'] })} />
        <Collapse open={billing.settlement === 'every_days'} innerClassName="pt-1">
          <Field label="كل كم يوم؟" error={errors.settleDays} className="max-w-[12rem]">
            <input
              value={billing.settleDays === undefined ? '' : String(billing.settleDays)}
              onChange={(e) => set({ settleDays: e.target.value === '' ? undefined : Number(integerDigits(e.target.value)) })}
              inputMode="numeric"
              placeholder="3"
              className={inputCls}
            />
          </Field>
        </Collapse>
        <p className="text-xs text-[#737373]">تسجّل كل تحويل يصلك في صفحة التحصيلات، وتظهر فيها الرسوم المتوقع خصمها من كل طلب.</p>
      </div>
    );
  if (billing.mode === 'per_shipment') {
    const timing = PAY_TIMINGS.find((t) => t.id === billing.payTiming);
    return (
      <div className="space-y-3 max-w-2xl">
        <div>
          <Chips label="كيف تدفع للشركة؟" options={PAY_METHODS} value={billing.payMethod ?? ''} onChange={(v) => set({ payMethod: v as ShippingBilling['payMethod'] })} />
          <FieldError message={errors.payMethod} />
        </div>
        <div>
          <Chips label="متى تدفع للشركة سعر كل شحنة؟" options={PAY_TIMINGS} value={billing.payTiming ?? ''} onChange={(v) => set({ payTiming: v as ShippingBilling['payTiming'] })} />
          {timing && <p className="text-xs text-[#737373] mt-1">{timing.hint}</p>}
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
  return <p className="text-xs text-[#737373] max-w-2xl">يُضاف سعر كل شحنة إلى المبلغ المستحق للشركة، وتسجّل السداد عندما تدفع في نهاية الشهر.</p>;
}
