import { Star } from 'lucide-react';
import { Field, SectionActions, inputCls, integerDigits } from '@/components/common/form';
import type { Section } from '@/lib/section-save';
import { Card } from '@/components/ui/card';
import { TierBadge } from '@/components/common/tier-badge';
import { TIER_RULES, useTierTexts } from '@/lib/customer-tier';
import type { OrderFlowSettings as Flow } from '@/lib/settings-store';

/** A whole-number setting with its unit, its label and a one-line explanation. */
function NumberSetting({ label, hint, unit, value, onChange }: { label: string; hint: string; unit: string; value: number; onChange: (v: number) => void }) {
  return (
    <Field label={label} hint={hint}>
      <div className="relative">
        <input value={String(value)} onChange={(e) => onChange(Number(integerDigits(e.target.value)) || 0)} inputMode="numeric" className={`${inputCls} pl-14`} />
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[var(--c-text-2)]">{unit}</span>
      </div>
    </Field>
  );
}

/**
 * Customers > إعدادات العملاء (owner, 2026-11-29; moved 2026-12-09): how each customer is rated from
 * their past orders and what each tier needs before shipping. The server applies these numbers
 * (customer_rating); the trust rate and the call amount are in Settings > تأكيد الطلبات.
 */
export function CustomerTiersCard({ f, setF, section }: { f: Flow; setF: (p: Partial<Flow>) => void; section?: Section }) {
  const tierTexts = useTierTexts();
  return (
    <Card
      icon={Star}
      title="تقييم العملاء في متجرك"
      description="يُقيَّم كل عميل من طلباته المنتهية السابقة، ويحدد التقييم ما يلزم قبل شحن طلبه. الطلب المرتجع يُحسب طلبًا مستلمًا لأن العميل استلمه. هذا التقييم من طلبات متجرك فقط."
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
        <NumberSetting
          label="عدد الرفض للحظر التلقائي"
          hint="بعد هذا العدد من الطلبات المرفوضة يُحظر الرقم في المتجر. اكتب 0 لإيقافه."
          unit="مرات"
          value={f.autoBlockRefusals ?? 3}
          onChange={(v) => setF({ autoBlockRefusals: v })}
        />
        <NumberSetting
          label="نسبة العميل الجيد"
          hint="العميل الذي يستلم بهذه النسبة فأكثر يكون «جيد»، وأقل منها حتى 50% يكون «خطر». الافتراضي 70%."
          unit="%"
          value={f.goodRate ?? 70}
          onChange={(v) => setF({ goodRate: Math.min(v, 100) })}
        />
        <NumberSetting
          label="أقل طلبات مستلمة للثقة"
          hint="لا يصبح العميل موثوقًا قبل أن يستلم هذا العدد من الطلبات."
          unit="طلبات"
          value={f.minDeliveredForTrusted ?? 3}
          onChange={(v) => setF({ minDeliveredForTrusted: v })}
        />
        <NumberSetting
          label="رفض خلال 30 يوم للخطر الشديد"
          hint="إذا رفض العميل هذا العدد خلال آخر 30 يومًا يصبح تقييمه «خطر جدًا». اكتب 0 لإيقافه."
          unit="مرات"
          value={f.criticalRefusals30d ?? 2}
          onChange={(v) => setF({ criticalRefusals30d: v })}
        />
        <NumberSetting
          label="عدد الطلبات المحسوبة"
          hint="تُحسب النسبة من أحدث هذا العدد من الطلبات المنتهية."
          unit="طلبات"
          value={f.rateWindowOrders ?? 10}
          onChange={(v) => setF({ rateWindowOrders: Math.max(v, 1) })}
        />
        <NumberSetting
          label="مدة الطلبات المحسوبة"
          hint="الطلبات الأقدم من هذه المدة لا تُحسب، فيتحسن تقييم العميل مع الوقت."
          unit="شهرًا"
          value={f.rateWindowMonths ?? 12}
          onChange={(v) => setF({ rateWindowMonths: Math.max(v, 1) })}
        />
      </div>
      <div className="rounded-container border border-[var(--c-line)] divide-y divide-[var(--c-line)] text-xs">
        {TIER_RULES.map((r) => (
          <div key={r.tier} className="flex flex-wrap items-center gap-2 p-2.5">
            <TierBadge tier={r.tier} compact />
            <span className="text-[var(--c-text)] flex-1 min-w-[12rem]">{r.rule}</span>
            <span className="text-[var(--c-brand)]">{tierTexts.action(r.tier)}</span>
          </div>
        ))}
      </div>

      {section && <SectionActions saveLabel="حفظ تقييم العملاء" section={section} />}
    </Card>
  );
}
