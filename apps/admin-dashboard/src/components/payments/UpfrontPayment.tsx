import type { ReactNode } from 'react';
import { Eye, HandCoins, ListChecks, Truck, WalletCards, type LucideIcon } from 'lucide-react';
import { Chips, Field, FieldError, UnitInput, type FieldErrors } from '@/components/common/form';
import { SettingsStep, SettingsSteps } from '@/components/common/SettingsSteps';
import { StatusNote } from '@/components/data-table/status-note';
import { prepayOf, useMethodSettings } from '@/components/payments/use-method-settings';
import { Card } from '@/components/ui/card';
import { Collapse } from '@/components/ui/collapse';
import { Switch } from '@/components/ui/switch';
import { COCO_PAY_ID } from '@/lib/coco-pay';
import { useCollection } from '@/lib/collection';
import { integrationsStore, type Integration, type PrepayPlan } from '@/lib/integrations-store';
import { formatMoney } from '@/lib/money';
import { useCocoPayNeed } from '@/lib/needs';
import { PLANS, prepayExample, validateAmounts, validateDeposit, validateOption, type OptionDraft } from '@/lib/payment-prepay';

const PLAN: Record<PrepayPlan, { icon: LucideIcon; title: string; description: string; example: string; affects: string }> = {
  full: {
    icon: WalletCards,
    title: 'دفع الطلب كله',
    description: 'يحوّل العميل كل المبلغ قبل الشحن، ولا يدفع شيئًا عند الاستلام.',
    example: 'خصم 5% على منتجات بقيمة 500 ج.م: يحوّل العميل 475 ج.م ومعها الشحن.',
    affects: 'صفحة إتمام الطلب، وإجمالي الطلب الجديد.',
  },
  shipping: {
    icon: Truck,
    title: 'دفع مصاريف الشحن فقط',
    description: 'يحوّل العميل مصاريف الشحن قبل الشحن، ويدفع ثمن المنتجات نقدًا عند الاستلام.',
    example: 'طلب بقيمة 500 ج.م وشحنه 60 ج.م: يحوّل العميل 60 ج.م، ويدفع 500 ج.م عند الاستلام.',
    affects: 'صفحة إتمام الطلب، والمبلغ الذي يحصّله المندوب.',
  },
  deposit: {
    icon: HandCoins,
    title: 'دفع عربون',
    description: 'يحوّل العميل جزءًا من الطلب قبل الشحن، ويدفع الباقي نقدًا عند الاستلام.',
    example: 'عربون 100 ج.م مع شحن مجاني على طلب بقيمة 500 ج.م: يحوّل العميل 100 ج.م، ويدفع 400 ج.م عند الاستلام.',
    affects: 'صفحة إتمام الطلب، والمبلغ الذي يحصّله المندوب.',
  },
};

const REWARDS: { id: OptionDraft['reward']; label: string }[] = [
  { id: 'none', label: 'بدون مكافأة' },
  { id: 'discount', label: 'خصم' },
  { id: 'shipping', label: 'شحن مجاني' },
  { id: 'both', label: 'خصم وشحن مجاني' },
];

/** What the customer gains by a choice, with its discount box. */
function Reward({ plan, value: o, set, errors }: { plan: PrepayPlan; value: OptionDraft; set: (p: Partial<OptionDraft>) => void; errors: FieldErrors }) {
  const percent = o.by === 'percent';
  return (
    <>
      <Chips
        label="مكافأة العميل على هذا الاختيار"
        options={plan === 'shipping' ? REWARDS.slice(0, 2) : REWARDS}
        value={o.reward}
        onChange={(id) => set({ reward: id as OptionDraft['reward'] })}
      />
      <Collapse open={o.reward === 'discount' || o.reward === 'both'} innerClassName="space-y-4">
        <Chips
          label="نوع الخصم"
          options={[
            { id: 'percent', label: 'نسبة من المنتجات' },
            { id: 'amount', label: 'مبلغ ثابت' },
          ]}
          value={o.by}
          onChange={(id) => set({ by: id as OptionDraft['by'] })}
        />
        <Field label={percent ? 'نسبة الخصم' : 'مبلغ الخصم'} error={errors[`${plan}Discount`]}>
          <UnitInput value={percent ? o.percent : o.amount} onChange={(v) => set(percent ? { percent: v } : { amount: v })} unit={percent ? '%' : 'ج.م'} />
        </Field>
      </Collapse>
    </>
  );
}

/** Settings > Upfront payment and rewards (owner, 2027-01-02): what the customer may pay ahead, and what each choice gives. */
export function UpfrontPage() {
  const [apps] = useCollection(integrationsStore);
  return <UpfrontPayment app={apps.find((a) => a.id === COCO_PAY_ID)!} />;
}

function UpfrontPayment({ app }: { app: Integration }) {
  const need = useCocoPayNeed('account', 'ضبط الدفع المقدم');
  const { saved, draft, set, errors, step } = useMethodSettings(app);
  const on = PLANS.filter((p) => draft[p].on);

  const choice = (plan: PrepayPlan, more?: ReactNode) => {
    const o = draft[plan];
    const own = plan === 'deposit' ? (['deposit', 'depositRule', 'depositValue', 'depositPercent'] as const) : ([plan] as const);
    return (
      <SettingsStep
        id={plan}
        {...PLAN[plan]}
        section={step(plan, [...own], () => ({
          // Judged on what is saved for the others: this card saves itself alone.
          ...(!o.on && !PLANS.some((p) => p !== plan && saved[p].on) ? { [`${plan}On`]: 'اترك اختيارًا واحدًا على الأقل ظاهرًا للعميل.' } : {}),
          ...(o.on ? validateOption(plan, o) : {}),
          ...(plan === 'deposit' ? validateDeposit(o.on, draft.depositRule, draft.depositValue, draft.depositPercent) : {}),
        }))}
      >
        <div>
          <Switch
            checked={o.on}
            onChange={(v) => set({ [plan]: { ...o, on: v } })}
            label="إظهار هذا الاختيار للعميل"
            className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
          />
          <FieldError message={errors[`${plan}On`] ?? errors.options} />
        </div>
        <Collapse open={o.on} innerClassName="space-y-4">
          {more}
          <Reward plan={plan} value={o} set={(p) => set({ [plan]: { ...o, ...p } })} errors={errors} />
        </Collapse>
      </SettingsStep>
    );
  };

  return (
    <SettingsSteps team need={need}>
      <Example draft={draft} />
      {choice('full')}
      {choice('shipping', <StatusNote tone="info" text="لا يوجد شحن مجاني هنا، لأن مصاريف الشحن هي المبلغ الذي يحوّله العميل. ولا يظهر هذا الاختيار إذا كان شحن الطلب مجانيًا." />)}
      {choice(
        'deposit',
        <>
          <Chips
            label="كيف يُحسب العربون؟"
            options={[
              { id: 'percent', label: 'نسبة من الطلب' },
              { id: 'fixed', label: 'مبلغ ثابت' },
            ]}
            value={draft.depositRule}
            onChange={(id) => set({ depositRule: id as typeof draft.depositRule })}
          />
          {draft.depositRule === 'percent' ? (
            <Field key="percent" label="نسبة العربون" hint="تُحسب من إجمالي الطلب." error={errors.depositValue}>
              <UnitInput value={draft.depositPercent} onChange={(depositPercent) => set({ depositPercent })} unit="%" />
            </Field>
          ) : (
            <Field key="fixed" label="مبلغ العربون" error={errors.depositValue}>
              <UnitInput value={draft.depositValue} onChange={(depositValue) => set({ depositValue })} unit="ج.م" />
            </Field>
          )}
        </>,
      )}
      <SettingsStep
        id="limits"
        icon={ListChecks}
        title="الاختيار الأول والحدود"
        description="أي اختيار يظهر محددًا للعميل؟ ولأي طلبات تظهر الاختيارات؟"
        example="إذا كانت أقل قيمة 300 ج.م: طلب بقيمة 200 ج.م يظهر له دفع الطلب كله فقط."
        affects="الاختيارات الظاهرة في صفحة إتمام الطلب."
        section={step('limits', ['defaultChoice', 'partMinOrder', 'maxOrderValue', 'extraFee'], () => validateAmounts(draft))}
      >
        {on.length > 1 && (
          <Chips
            label="الاختيار المحدد أولًا للعميل"
            options={on.map((p) => ({ id: p === 'full' ? 'wallet' : p, label: PLAN[p].title }))}
            value={draft.defaultChoice}
            onChange={(id) => set({ defaultChoice: id as typeof draft.defaultChoice })}
          />
        )}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <Field label="أقل قيمة للشحن فقط أو العربون (اختياري)" hint="اتركها فارغة ليظهر الاختياران لكل الطلبات." error={errors.partMinOrder}>
            <UnitInput value={draft.partMinOrder} onChange={(partMinOrder) => set({ partMinOrder })} unit="ج.م" />
          </Field>
          <Field label="أقصى قيمة للطلب (اختياري)" hint="لا يظهر الدفع بالتحويل للطلبات الأعلى منها." error={errors.maxOrderValue}>
            <UnitInput value={draft.maxOrderValue} onChange={(maxOrderValue) => set({ maxOrderValue })} unit="ج.م" />
          </Field>
          <Field label="رسوم إضافية (اختياري)" hint="تُضاف إلى الطلب. الأفضل تركها فارغة." error={errors.extraFee}>
            <UnitInput value={draft.extraFee} onChange={(extraFee) => set({ extraFee })} unit="ج.م" />
          </Field>
        </div>
      </SettingsStep>
    </SettingsSteps>
  );
}

const PRODUCTS = 500;
const SHIPPING = 60;

/** One order as the customer would see it, following every choice on the page before it is saved. */
function Example({ draft }: { draft: Parameters<typeof prepayOf>[0] }) {
  const rows = prepayExample(prepayOf(draft), PRODUCTS, SHIPPING, Number(draft.extraFee) || 0);
  return (
    <Card
      icon={Eye}
      title="ما يراه العميل عند الدفع"
      description={`مثال على طلب منتجاته ${formatMoney(PRODUCTS)} وشحنه ${formatMoney(SHIPPING)}، يتغير مع كل اختيار في هذه الصفحة.`}
    >
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.plan} className="rounded-container border border-[var(--c-line)] bg-[var(--c-surface-2)] p-3">
            <p className="text-sm font-bold text-[var(--c-text)]">{PLAN[r.plan].title}</p>
            <p className="mt-0.5 text-xs text-[var(--c-text-2)]">
              تحويل {formatMoney(r.now)} الآن، {r.later > 0 ? `و${formatMoney(r.later)} عند الاستلام` : 'ولا شيء عند الاستلام'}
            </p>
            {(r.discount > 0 || r.freeShipping) && (
              <p className="mt-0.5 text-xs text-[var(--c-brand)]">
                {[r.discount > 0 ? `خصم ${formatMoney(r.discount)}` : '', r.freeShipping ? 'شحن مجاني' : ''].filter(Boolean).join(' و')}
              </p>
            )}
          </li>
        ))}
        {rows.length === 0 && <li className="text-xs text-[var(--c-text-2)]">لا يوجد اختيار ظاهر لهذا الطلب، فيُطلب من العميل دفع الطلب كله.</li>}
      </ul>
    </Card>
  );
}
