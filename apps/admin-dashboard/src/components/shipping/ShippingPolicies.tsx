import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Collapse } from '@/components/ui/collapse';
import { Switch } from '@/components/ui/switch';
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

/** The chosen answer in words, shown on the closed row. */
const ruleText = (v: CostPolicy) =>
  v.rule === 'customer_fixed' && v.fixedAmount ? `مبلغ ثابت على العميل: ${v.fixedAmount} ج.م` : RULES.find((r) => r.id === v.rule)?.label ?? '';

/** One "who pays" question as a row that opens on a tap (owner, 2026-12-01), closed at first with the chosen answer showing. */
const PolicyChoice: React.FC<{ title: string; hint: string; value: CostPolicy; onChange: (v: CostPolicy) => void }> = ({ title, hint, value, onChange }) => {
  const [open, setOpen] = useState(false);
  return (
  <div className="rounded-container border border-[#C8C8C8] bg-[#F4FBF7]">
    <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="motion-micro w-full flex items-center justify-between gap-3 p-3 text-right cursor-pointer">
      <span className="min-w-0">
        <span className="block text-xs font-bold text-[#333333]">{title}</span>
        <span className="block text-[11px] text-[#0B5E3B] mt-0.5">{ruleText(value)}</span>
      </span>
      <ChevronDown className={cn('motion-micro w-4 h-4 shrink-0 text-[#555555]', open && 'rotate-180')} />
    </button>
    <Collapse open={open} innerClassName="px-3 pb-3 space-y-2">
    <span className="block text-[11px] text-[#737373]">{hint}</span>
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
    </Collapse>
  </div>
  );
};

/** Shipping cost policies: free shipping threshold, COD fee, and who pays refusals, returns and exchanges. */
export const ShippingPoliciesSection: React.FC<{ value: Policies; onChange: (v: Policies) => void }> = ({ value, onChange }) => {
  const set = (patch: Partial<Policies>) => onChange({ ...value, ...patch });
  return (
    <section className="motion-enter bg-white rounded-surface border border-[#C8C8C8] shadow-xs p-4 sm:p-5 space-y-4">
      <header>
        <h2 className="text-sm sm:text-base font-bold text-[#333333]">السياسات</h2>
        <p className="text-xs text-[#555555] mt-0.5">الأرقام التي تُحسب منها تلقائيًا مصاريف رفض الاستلام والمرتجع والاستبدال، ويمكنك تعديلها في كل مرة.</p>
      </header>

      {/* On and off switches, the amount under them (owner, 2026-12-01). Off saves nothing. */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
        <div className="rounded-container border border-[#C8C8C8] bg-[#F4FBF7] p-3">
          <Switch
            checked={value.freeShippingFrom !== undefined}
            onChange={(on) => set({ freeShippingFrom: on ? 0 : undefined })}
            label="شحن مجاني للطلبات الكبيرة"
            description="الشحن مجاني للعميل إذا بلغت قيمة المنتجات المبلغ الذي تكتبه، في المتجر الإلكتروني."
          />
          <Collapse open={value.freeShippingFrom !== undefined} innerClassName="pt-2.5">
            <MoneyInput className="max-w-[12rem]" value={value.freeShippingFrom || undefined} onChange={(v) => set({ freeShippingFrom: v ?? 0 })} label="الشحن مجاني إذا بلغ الطلب" />
          </Collapse>
        </div>
        <div className="rounded-container border border-[#C8C8C8] bg-[#F4FBF7] p-3">
          <Switch
            checked={value.codFee !== undefined}
            onChange={(on) => set({ codFee: on ? 0 : undefined })}
            label="رسوم على الدفع عند الاستلام"
            description="مبلغ يُضاف إلى حساب الطلب إذا اختار العميل الدفع عند الاستلام."
          />
          <Collapse open={value.codFee !== undefined} innerClassName="pt-2.5">
            <MoneyInput className="max-w-[12rem]" value={value.codFee || undefined} onChange={(v) => set({ codFee: v ?? 0 })} label="رسوم الدفع عند الاستلام" />
          </Collapse>
        </div>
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
