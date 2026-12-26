import React, { useRef, useState } from 'react';
import { ChevronDown, Scale } from 'lucide-react';
import { Collapse } from '@/components/ui/collapse';
import { useOpenInView } from '@/hooks/use-open-in-view';
import { Switch } from '@/components/ui/switch';
import { cn } from 'cn';
import { decimalDigits } from '@/components/common/form';
import { SettingsStep } from '@/components/common/SettingsSteps';
import type { Section } from '@/lib/section-save';
import { type CostPolicy, type CostRule, type ShippingPolicies as Policies } from '@/lib/integrations-store';
import { formatMoney } from '@/lib/money';

const inputCls =
  'motion-micro h-10 w-full px-3 pl-12 rounded-control border border-[var(--c-line)] bg-[var(--c-surface)] text-sm text-[var(--c-text)] placeholder:text-[var(--c-muted)] focus:outline-none focus:border-[var(--c-brand)] focus:ring-1 focus:ring-[var(--c-brand)]';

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
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[var(--c-text-2)]">ج.م</span>
    </div>
  );
};

/** The chosen answer in words, shown on the closed row. */
const ruleText = (v: CostPolicy) =>
  v.rule === 'customer_fixed' && v.fixedAmount ? `مبلغ ثابت على العميل: ${formatMoney(v.fixedAmount)}` : (RULES.find((r) => r.id === v.rule)?.label ?? '');

/** One "who pays" question as a row that opens on a tap (owner, 2026-12-01), closed at first with the chosen answer showing. */
const PolicyChoice: React.FC<{ title: string; hint: string; value: CostPolicy; onChange: (v: CostPolicy) => void }> = ({ title, hint, value, onChange }) => {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useOpenInView(open, box);
  return (
    <div ref={box} className="rounded-container border border-[var(--c-line)] bg-[var(--c-surface-2)]">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="motion-micro w-full flex items-center justify-between gap-3 p-3 text-right cursor-pointer"
      >
        <span className="min-w-0">
          <span className="block text-xs font-bold text-[var(--c-text)]">{title}</span>
          <span className="block text-[11px] text-[var(--c-brand)] mt-0.5">{ruleText(value)}</span>
        </span>
        <ChevronDown className={cn('motion-micro w-4 h-4 shrink-0 text-[var(--c-text-2)]', open && 'rotate-180')} />
      </button>
      <Collapse open={open} innerClassName="px-3 pb-3 space-y-2">
        <span className="block text-[11px] text-[var(--c-muted)]">{hint}</span>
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
                value.rule === r.id
                  ? 'bg-[var(--c-brand)] text-[var(--c-on-brand)] border-transparent'
                  : 'bg-[var(--c-surface)] text-[var(--c-text)] border-[var(--c-line)] hover:bg-[var(--c-brand-soft)]',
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
export const ShippingPoliciesSection: React.FC<{
  value: Policies;
  onChange: (v: Policies) => void;
  /** What the server holds, for the closed head. */ was: Policies;
  section: Section;
}> = ({ value, onChange, was, section }) => {
  const set = (patch: Partial<Policies>) => onChange({ ...value, ...patch });
  return (
    <SettingsStep
      id="policies"
      icon={Scale}
      title="الشحن المجاني ومن يدفع المصاريف"
      description="من يتحمل الشحن عند رفض الاستلام أو المرتجع أو الاستبدال؟"
      value={was.freeShippingFrom ? `شحن مجاني من ${formatMoney(was.freeShippingFrom)}` : was.freeShippingFrom === 0 ? 'الشحن مجاني دائمًا' : 'بدون شحن مجاني'}
      example="إذا كان الشحن المجاني يبدأ من 1000 ج.م: سلة بقيمة 1200 ج.م شحنها مجاني، وسلة بقيمة 800 ج.م يدفع العميل سعر شحنها."
      affects="إجمالي الطلب في المتجر، وحساب المرتجع والاستبدال ورفض الاستلام للطلبات المشحونة مع هذه الشركة."
      section={section}
    >
      {/* On and off switches, the amount under them (owner, 2026-12-01). Off saves nothing. */}
      <div>
        <div className="rounded-container border border-[var(--c-line)] bg-[var(--c-surface-2)] p-3">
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
    </SettingsStep>
  );
};
