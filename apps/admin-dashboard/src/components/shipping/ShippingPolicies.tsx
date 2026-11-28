import React from 'react';
import { Collapse } from '@/components/ui/collapse';
import { cn } from 'cn';
import { type CostPolicy, type CostRule, type ShippingPolicies as Policies } from '@/lib/integrations-store';

const inputCls =
  'motion-micro h-10 w-full px-3 pl-12 rounded-control border border-[#C8C8C8] bg-white text-sm text-[#333333] placeholder:text-[#737373] focus:outline-none focus:border-[#0F9D58] focus:ring-1 focus:ring-[#0F9D58]';

const RULES: { id: CostRule; label: string }[] = [
  { id: 'store', label: 'يتحملها المتجر' },
  { id: 'customer_full', label: 'يدفعها العميل كاملة' },
  { id: 'customer_half', label: 'يدفع العميل نصفها' },
  { id: 'customer_fixed', label: 'مبلغ ثابت على العميل' },
];

const num = (v: string) => (v === '' ? undefined : Number(v));
const str = (n?: number) => (n === undefined ? '' : String(n));

export const MoneyInput: React.FC<{ value?: number; onChange: (v?: number) => void; label: string; placeholder?: string; className?: string }> = ({
  value,
  onChange,
  label,
  placeholder = '0',
  className,
}) => (
  <div className={cn('relative', className)}>
    <input
      value={str(value)}
      onChange={(e) => onChange(num(e.target.value.replace(/[^\d.]/g, '')))}
      inputMode="decimal"
      placeholder={placeholder}
      aria-label={label}
      className={inputCls}
    />
    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#555555]">ج.م</span>
  </div>
);

const PolicyChoice: React.FC<{ title: string; hint: string; value: CostPolicy; onChange: (v: CostPolicy) => void }> = ({ title, hint, value, onChange }) => (
  <div className="rounded-container border border-[#C8C8C8] bg-[#F4FBF7] p-3 space-y-2">
    <div className="pb-1.5 border-b border-[#0F9D58]/30">
      <span className="block text-xs font-bold text-[#333333]">{title}</span>
      <span className="block text-[11px] text-[#737373] mt-0.5">{hint}</span>
    </div>
    <div role="radiogroup" aria-label={title} className="flex flex-wrap gap-1.5">
      {RULES.map((r) => (
        <button
          key={r.id}
          type="button"
          role="radio"
          aria-checked={value.rule === r.id}
          onClick={() => onChange({ ...value, rule: r.id })}
          className={cn(
            'motion-micro motion-press px-3 py-1.5 rounded-control text-xs font-bold border cursor-pointer',
            value.rule === r.id ? 'bg-[#0F9D58] text-white border-transparent' : 'bg-white text-[#333333] border-[#C8C8C8] hover:bg-[#EAF7F0]',
          )}
        >
          {r.label}
        </button>
      ))}
    </div>
    <Collapse open={!!(value.rule === 'customer_fixed')} innerClassName="pt-2">
      <MoneyInput className="max-w-[12rem]" value={value.fixedAmount} onChange={(v) => onChange({ ...value, fixedAmount: v })} label={`${title}: المبلغ الثابت`} />
    </Collapse>
  </div>
);

/** Shipping cost policies: free shipping threshold, COD fee, and who pays refusals, returns and exchanges. */
export const ShippingPoliciesSection: React.FC<{ value: Policies; onChange: (v: Policies) => void }> = ({ value, onChange }) => {
  const set = (patch: Partial<Policies>) => onChange({ ...value, ...patch });
  return (
    <section className="motion-enter bg-white rounded-surface border border-[#C8C8C8] shadow-xs p-4 sm:p-5 space-y-4">
      <header>
        <h2 className="text-sm sm:text-base font-bold text-[#333333]">السياسات</h2>
        <p className="text-xs text-[#555555] mt-0.5">الأرقام التي تُحسب منها تلقائيًا مصاريف رفض الاستلام والمرتجع والاستبدال، ويمكنك تعديلها في كل مرة.</p>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-[#555555]">شحن مجاني إذا بلغ الطلب</span>
          <MoneyInput value={value.freeShippingFrom} onChange={(v) => set({ freeShippingFrom: v })} label="شحن مجاني إذا بلغ الطلب" />
          <span className="text-[11px] text-[#737373]">يُطبّق في المتجر الإلكتروني عندما تكون هذه الطريقة هي الافتراضية.</span>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-[#555555]">رسوم التحصيل عند الاستلام</span>
          <MoneyInput value={value.codFee} onChange={(v) => set({ codFee: v })} label="رسوم التحصيل عند الاستلام" />
          <span className="text-[11px] text-[#737373]">تُضاف إلى الطلب إذا اختار العميل الدفع عند الاستلام.</span>
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <PolicyChoice title="من يدفع رفض الاستلام؟" hint="رفض العميل الطلب عندما وصل إليه المندوب." value={value.refusal} onChange={(v) => set({ refusal: v })} />
        <PolicyChoice title="من يدفع المرتجع؟" hint="استلم العميل الطلب ثم أرجع قطعًا لسبب من جهته، مثل تغيير رأيه." value={value.returns} onChange={(v) => set({ returns: v })} />
        <PolicyChoice title="من يدفع الاستبدال؟" hint="استبدال قطعة لسبب من جهة العميل، ويشمل الشحن ذهابًا وإيابًا." value={value.exchange} onChange={(v) => set({ exchange: v })} />
        <PolicyChoice
          title="من يدفع إذا كان العيب من المتجر؟"
          hint="قطعة تالفة، أو مقاس أو لون غير المطلوب، أو منتج آخر. يُطبَّق على المرتجع والاستبدال."
          value={value.storeFault ?? { rule: 'store' }}
          onChange={(v) => set({ storeFault: v })}
        />
      </div>
    </section>
  );
};
