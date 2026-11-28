import { Collapse } from '@/components/ui/collapse';
import { Chips, Field, inputCls } from '@/components/common/form';
import { MoneyInput } from '@/components/shipping/ShippingPolicies';
import { formatMoney } from '@/lib/money';
import type { BillingMode, CarrierFees, ShippingBilling } from '@/lib/integrations-store';

const MODES: { id: BillingMode; label: string; hint: string }[] = [
  { id: 'deduct', label: 'تخصم من التحصيل', hint: 'تأخذ الشركة مصاريف الشحن ورسومها من المبالغ التي حصّلتها، وتحوّل لك الباقي.' },
  { id: 'prepaid', label: 'رصيد مدفوع مقدمًا', hint: 'تشحن رصيدًا لدى الشركة (مثل 5000 ج.م)، ويُخصم منه ثمن كل شحنة.' },
  { id: 'invoice', label: 'فاتورة آخر الشهر', hint: 'تُجمع مصاريف الشحنات وتدفعها للشركة في نهاية الشهر.' },
];

const PICKUP: { id: CarrierFees['pickupMode']; label: string }[] = [
  { id: 'none', label: 'بدون رسوم' },
  { id: 'per_visit', label: 'لكل زيارة' },
  { id: 'per_shipment', label: 'لكل شحنة' },
];

/**
 * How the store pays this shipping company and the company's own fees. Shipment prices come from
 * the prices section below; these settings decide where the cost is taken from and what is added.
 */
export function ShippingBillingSection({
  billing,
  fees,
  onBilling,
  onFees,
}: {
  billing: ShippingBilling;
  fees: CarrierFees;
  onBilling: (v: ShippingBilling) => void;
  onFees: (v: CarrierFees) => void;
}) {
  const mode = MODES.find((m) => m.id === billing.mode)!;
  const low = billing.mode === 'prepaid' && billing.lowBalanceAt !== undefined && (billing.balance ?? 0) < billing.lowBalanceAt;
  return (
    <section className="motion-enter bg-white rounded-surface border border-[#C8C8C8] shadow-xs p-4 sm:p-5 space-y-4">
      <header>
        <h2 className="text-sm sm:text-base font-bold text-[#333333]">المحاسبة مع الشركة</h2>
        <p className="text-xs text-[#555555] mt-0.5">كيف تدفع للشركة، ورسومها على الاستلام والتحصيل. أسعار الشحن والإرجاع والاستبدال في قسم الأسعار.</p>
      </header>

      <div className="space-y-2">
        <Chips label="كيف تدفع للشركة؟" options={MODES} value={billing.mode} onChange={(v) => onBilling({ ...billing, mode: v as BillingMode })} />
        <p className="text-[11px] text-[#737373]">{mode.hint}</p>
      </div>

      {billing.mode === 'prepaid' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
          <Field label="الرصيد الحالي لدى الشركة" hint="عدّله عندما تشحن رصيدًا جديدًا. يُخصم منه ثمن كل شحنة تلقائيًا.">
            <MoneyInput value={billing.balance} onChange={(v) => onBilling({ ...billing, balance: v })} label="الرصيد الحالي" />
          </Field>
          <Field label="نبّهني عندما يقل الرصيد عن" hint="يظهر التنبيه في صفحة التحصيلات.">
            <MoneyInput value={billing.lowBalanceAt} onChange={(v) => onBilling({ ...billing, lowBalanceAt: v })} label="حد التنبيه" />
          </Field>
          {low && <p className="sm:col-span-2 rounded-container bg-rose-50 text-rose-700 p-3 text-xs font-bold">الرصيد أقل من حد التنبيه، اشحن رصيدًا قبل الشحنات القادمة.</p>}
        </div>
      )}

      {billing.mode === 'invoice' && (
        <div className="flex flex-wrap items-center gap-3 rounded-container bg-[#F4FBF7] border border-[#C8C8C8] p-3 max-w-2xl">
          <span className="text-xs text-[#333333]">
            مستحق للشركة منذ آخر سداد: <b>{formatMoney(billing.owed ?? 0)}</b>
          </span>
          {(billing.owed ?? 0) > 0 && (
            <button type="button" onClick={() => onBilling({ ...billing, owed: 0 })} className="motion-micro motion-press px-3 py-1.5 rounded-control text-xs font-bold bg-white border border-[#A8A8A8] text-[#333333] cursor-pointer">
              سجّل سداد الفاتورة
            </button>
          )}
        </div>
      )}

      <div className="space-y-2 max-w-2xl">
        <Chips label="رسوم استلام الشحنات من المتجر" options={PICKUP} value={fees.pickupMode} onChange={(v) => onFees({ ...fees, pickupMode: v as CarrierFees['pickupMode'] })} />
        <Collapse open={!!(fees.pickupMode !== 'none')} innerClassName="pt-2">
          <MoneyInput className="max-w-[12rem]" value={fees.pickupFee} onChange={(v) => onFees({ ...fees, pickupFee: v })} label="رسوم الاستلام" />
        </Collapse>
        {fees.pickupMode === 'per_visit' && <p className="text-[11px] text-[#737373]">رسوم الزيارة لا تُحسب على طلب بعينه.</p>}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
        <Field label="رسوم التحصيل (نسبة من المبلغ)" hint="تأخذها الشركة على المبلغ الذي تحصّله من العميل.">
          <div className="relative">
            <input
              value={fees.collectionPercent === undefined ? '' : String(fees.collectionPercent)}
              onChange={(e) => {
                const v = e.target.value.replace(/[^\d.]/g, '');
                onFees({ ...fees, collectionPercent: v === '' ? undefined : Math.min(Number(v), 100) });
              }}
              inputMode="decimal"
              placeholder="0"
              className={`${inputCls} pl-10`}
            />
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#555555]">%</span>
          </div>
        </Field>
        <Field label="رسوم التحصيل (مبلغ لكل طلب)" hint="تُضاف إلى النسبة إن وُجدت.">
          <MoneyInput value={fees.collectionFixed} onChange={(v) => onFees({ ...fees, collectionFixed: v })} label="رسوم التحصيل لكل طلب" />
        </Field>
      </div>
    </section>
  );
}
