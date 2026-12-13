import { Globe2, ShieldCheck } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Chips, Field, SectionActions, inputCls, integerDigits } from '@/components/common/form';
import { PlatformBadge } from '@/components/common/tier-badge';
import { CustomerTiersCard } from '@/components/settings/CustomerTiersCard';
import { PLATFORM_RULES } from '@/lib/customer-tier';
import { useSettingsDraft } from '@/lib/settings-draft';
import { currentUser } from '@/lib/api/session';
import type { OrderFlowSettings } from '@/lib/settings-store';

const RISKY_CHOICES = [
  { id: 'warn', label: 'إظهار التنبيه فقط' },
  { id: 'critical', label: 'معاملته كعميل «خطر جدًا»' },
  { id: 'block', label: 'حظره في المتجر' },
];

const RISKY_HINTS: Record<string, string> = {
  warn: 'يظهر تقييم العميل على المنصة بجانب تقييمه في متجرك، ويبقى القرار لك.',
  critical: 'يلزم الاتصال بالعميل وتسجيل الدفع الجزئي قبل تجهيز طلبه، مثل العميل «خطر جدًا» في متجرك.',
  block: 'لا يقبل المتجر طلبات جديدة من رقمه حتى يتحسن تقييمه على المنصة.',
};

/**
 * Customers > إعدادات العملاء (owner, 2026-12-09): every customer rule of the store in one place:
 * the store's own rating and automatic block, the trust rate, and what the store does with a
 * number the platform rates risky. Each card saves only its own fields.
 */
export function CustomerSettings() {
  const { draft, setDraft, partOf } = useSettingsDraft();
  if (currentUser()?.role !== 'owner')
    return (
      <Card icon={ShieldCheck} title="إعدادات العملاء" description="قواعد تقييم العملاء وحظرهم.">
        <p className="text-xs text-[var(--c-text-2)]">إعدادات العملاء متاحة لمالك المتجر فقط.</p>
      </Card>
    );
  const f = draft.orderFlow;
  const setF = (p: Partial<OrderFlowSettings>) => setDraft((d) => ({ ...d, orderFlow: { ...d.orderFlow, ...p } }));
  const flow = partOf('orderFlow');
  const c = draft.confirmation;
  const risky = f.platformRisky ?? 'warn';

  return (
    <div className="space-y-3">
      <CustomerTiersCard
        f={f}
        setF={setF}
        section={flow('tiers', ['autoBlockRefusals', 'goodRate', 'minDeliveredForTrusted', 'criticalRefusals30d', 'rateWindowOrders', 'rateWindowMonths'])}
      />

      <Card icon={ShieldCheck} title="نسبة الثقة" description="العميل الذي يستلم طلباته بهذه النسبة فأكثر يكون موثوقًا، ويُؤكَّد طلبه تلقائيًا.">
        <Field label="نسبة الثقة" hint="إذا تُركت فارغة تكون 85%." className="max-w-sm">
          <div className="relative">
            <input
              value={c.trustedRate === undefined ? '' : String(c.trustedRate)}
              onChange={(e) => {
                const v = integerDigits(e.target.value);
                setDraft((d) => ({ ...d, confirmation: { ...d.confirmation, trustedRate: v === '' ? undefined : Math.min(Number(v), 100) } }));
              }}
              inputMode="numeric"
              placeholder="85"
              className={`${inputCls} pl-10`}
            />
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[var(--c-text-2)]">%</span>
          </div>
        </Field>
        <SectionActions saveLabel="حفظ نسبة الثقة" section={partOf('confirmation')('trust', ['trustedRate'])} />
      </Card>

      <Card
        icon={Globe2}
        title="تقييم العميل على المنصة"
        description="كيف استلم رقم العميل طلباته من كل المتاجر على المنصة. يظهر بجانب تقييمه في متجرك، بالأرقام فقط ودون أسماء المتاجر."
      >
        <div className="rounded-container border border-[var(--c-line)] divide-y divide-[var(--c-line)] text-xs">
          {PLATFORM_RULES.map((r) => (
            <div key={r.tier} className="flex flex-wrap items-center gap-2 p-2.5">
              <PlatformBadge tier={r.tier} compact />
              <span className="text-[var(--c-text)] flex-1 min-w-[12rem]">{r.rule}</span>
            </div>
          ))}
        </div>
        <p className="text-xs text-[var(--c-text-2)]">
          يُحسب من أحدث 20 طلبًا شُحن للرقم خلال 12 شهرًا. الطلب الملغي قبل الشحن لا يُعد رفضًا. والرفض الذي تسجله خطأً من المندوب في صفحة الطلب لا يُحسب على المنصة.
        </p>
        <Chips
          label="العميل «خطر على المنصة» في المتجر"
          options={RISKY_CHOICES}
          value={risky}
          onChange={(id) => setF({ platformRisky: id as OrderFlowSettings['platformRisky'] })}
        />
        <p className="text-xs text-[var(--c-text-2)]">{RISKY_HINTS[risky]}</p>
        <SectionActions saveLabel="حفظ قاعدة المنصة" section={flow('platform', ['platformRisky'])} />
      </Card>
    </div>
  );
}
