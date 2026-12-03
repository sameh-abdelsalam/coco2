import React, { useState } from 'react';
import { ChevronDown, ScrollText } from 'lucide-react';
import { Collapse } from '@/components/ui/collapse';
import { Switch } from '@/components/ui/switch';
import { cn } from 'cn';
import { decimalDigits } from '@/components/common/form';
import { type CostPolicy, type CostRule, type ShippingPolicies as Policies } from '@/lib/integrations-store';

const inputCls =
  'motion-micro h-10 w-full px-3 pl-12 rounded-control border border-[#D4D4D4] bg-white text-sm text-[#000000] placeholder:text-[#000000] focus:outline-none focus:border-[#1ED760] focus:ring-1 focus:ring-[#1ED760]';

const RULES: { id: CostRule; label: string }[] = [
  { id: 'store', label: 'يتحملها المتجر' },
  { id: 'customer_full', label: 'يدفعها العميل كاملة' },
  { id: 'customer_half', label: 'يدفع العميل نصفها' },
  { id: 'customer_fixed', label: 'مبلغ ثابت على العميل' },
];

/** The typed text as a number: empty (or a lone dot) is no amount. */
const num = (v: string) => (v === '' || v === '.' ? undefined : Number(v));
const str = (n?: number) => (n === undefined ? '' : String(n));

/** Arabic-Indic digits become English, one dot, at most two decimals (piasters). */
const moneyText = (v: string) => decimalDigits(v).replace(/(\.\d{0,2}).*$/, '$1');

/**
 * The typed text is kept while the merchant types, so "12." or "0.5" can be written (a number
 * alone turns "12." back into "12"); a new value from outside (a reset, a bulk fill, a copied
 * price list) replaces it.
 */
export function useNumberText(value: number | undefined) {
  const [text, setText] = useState(() => str(value));
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    if (num(text) !== value) setText(str(value));
  }
  return [text, setText] as const;
}

export const MoneyInput: React.FC<{ value?: number; onChange: (v?: number) => void; label: string; placeholder?: string; className?: string }> = ({
  value,
  onChange,
  label,
  placeholder = '0',
  className,
}) => {
  const [text, setText] = useNumberText(value);
  return (
    <div className={cn('relative', className)}>
      <input
        value={text}
        onChange={(e) => {
          const t = moneyText(e.target.value);
          setText(t);
          onChange(num(t));
        }}
        inputMode="decimal"
        placeholder={placeholder}
        aria-label={label}
        className={inputCls}
      />
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#000000]">ج.م</span>
    </div>
  );
};

/** The chosen answer in words, shown on the closed row. */
const ruleText = (v: CostPolicy) =>
  v.rule === 'customer_fixed' && v.fixedAmount ? `مبلغ ثابت على العميل: ${v.fixedAmount} ج.م` : (RULES.find((r) => r.id === v.rule)?.label ?? '');

/** One "who pays" question as a row that opens on a tap (owner, 2026-12-01), closed at first with the chosen answer showing. */
const PolicyChoice: React.FC<{ title: string; hint: string; value: CostPolicy; onChange: (v: CostPolicy) => void }> = ({ title, hint, value, onChange }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-container border border-[#D4D4D4] bg-[#FFFFFF]">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="motion-micro w-full flex items-center justify-between gap-3 p-3 text-right cursor-pointer"
      >
        <span className="min-w-0">
          <span className="block text-xs font-bold text-[#000000]">{title}</span>
          <span className="block text-[11px] text-[#000000] mt-0.5">{ruleText(value)}</span>
        </span>
        <ChevronDown className={cn('motion-micro w-4 h-4 shrink-0 text-[#000000]', open && 'rotate-180')} />
      </button>
      <Collapse open={open} innerClassName="px-3 pb-3 space-y-2">
        <span className="block text-[11px] text-[#000000]">{hint}</span>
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
                value.rule === r.id ? 'bg-[#1DB954] text-[#000000] border-transparent' : 'bg-white text-[#000000] border-[#D4D4D4] hover:bg-[#F2F2F2]',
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
    <section className="motion-enter bg-white rounded-surface border border-[#D4D4D4] shadow-xs p-4 sm:p-5 space-y-4">
      <header className="flex items-start gap-3">
        <span className="w-9 h-9 shrink-0 rounded-icon bg-[#000000] flex items-center justify-center">
          <ScrollText className="w-4 h-4 text-[#1ED760]" aria-hidden="true" />
        </span>
        <div>
          <h2 className="text-sm sm:text-base font-bold text-[#000000]">السياسات</h2>
          <p className="text-xs text-[#000000] mt-0.5">الأرقام التي تُحسب منها تلقائيًا مصاريف رفض الاستلام والمرتجع والاستبدال، ويمكنك تعديلها في كل مرة.</p>
        </div>
      </header>

      {/* On and off switches, the amount under them (owner, 2026-12-01). Off saves nothing. */}
      <div>
        <div className="rounded-container border border-[#D4D4D4] bg-[#FFFFFF] p-3">
          <Switch
            checked={value.freeShippingFrom !== undefined}
            onChange={(on) => set({ freeShippingFrom: on ? 0 : undefined })}
            label="شحن مجاني للطلبات الكبيرة"
            description="الشحن مجاني للعميل إذا بلغت قيمة المنتجات المبلغ الذي تكتبه، في المتجر الإلكتروني."
          />
          <Collapse open={value.freeShippingFrom !== undefined} innerClassName="pt-2.5">
            <MoneyInput
              className="max-w-[12rem]"
              value={value.freeShippingFrom || undefined}
              onChange={(v) => set({ freeShippingFrom: v ?? 0 })}
              label="الشحن مجاني إذا بلغ الطلب"
            />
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
