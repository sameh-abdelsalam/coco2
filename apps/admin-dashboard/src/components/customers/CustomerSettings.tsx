import { countWords } from '@/lib/count-words';
import { Ban, CalendarRange, Globe2, ShieldCheck, Star } from 'lucide-react';
import { CardTable } from '@/components/ui/card';
import { Chips, Field, UnitInput } from '@/components/common/form';
import { SettingsStep, SettingsSteps } from '@/components/common/SettingsSteps';
import { PlatformBadge, TierBadge } from '@/components/common/tier-badge';
import { PLATFORM_RULES, TIER_RULES, useTierTexts } from '@/lib/customer-tier';
import { useSettingsDraft } from '@/lib/settings-draft';
import type { OrderFlowSettings } from '@/lib/settings-store';

const RISKY_CHOICES = [
  { id: 'warn', label: 'إظهار التنبيه فقط' },
  { id: 'critical', label: 'معاملته كعميل «خطر جدًا»' },
  { id: 'block', label: 'حظره في المتجر' },
];

const RISKY_HINTS: Record<string, string> = {
  warn: 'يظهر تقييم العميل على المنصة بجانب تقييمه في المتجر، ويبقى القرار للمتجر.',
  critical: 'يلزم الاتصال بالعميل وتسجيل الدفع الجزئي قبل تجهيز طلبه، مثل العميل «خطر جدًا» في المتجر.',
  block: 'لا يقبل المتجر طلبات جديدة من رقمه حتى يتحسن تقييمه على المنصة.',
};

/**
 * Customers > الإعدادات: every customer rule of the store, one question a step. The server applies
 * them (SQL `customer_rating`, `customers/rating.go`).
 */
export function CustomerSettings() {
  const { saved, draft, setDraft, partOf, partsOf } = useSettingsDraft();
  const tierTexts = useTierTexts();
  const f = draft.orderFlow;
  const was = saved.orderFlow;
  const setF = (p: Partial<OrderFlowSettings>) => setDraft((d) => ({ ...d, orderFlow: { ...d.orderFlow, ...p } }));
  const flow = partOf('orderFlow');
  const trusted = draft.confirmation.trustedRate;
  const risky = f.platformRisky ?? 'warn';

  /** A whole number of the customer rules. */
  const number = (
    key: 'goodRate' | 'minDeliveredForTrusted' | 'autoBlockRefusals' | 'criticalRefusals30d' | 'rateWindowOrders' | 'rateWindowMonths',
    byDefault: number,
    label: string,
    unit: string,
    hint: string,
    max = Infinity,
  ) => (
    <Field label={label} hint={hint}>
      <UnitInput integer unit={unit} value={String(f[key] ?? byDefault)} onChange={(v) => setF({ [key]: Math.min(Number(v) || 0, max) })} />
    </Field>
  );

  return (
    <SettingsSteps first="good">
      <SettingsStep
        id="good"
        icon={Star}
        title="العميل الجيد"
        description="ما نسبة الطلبات التي يستلمها العميل ليكون تقييمه «جيد»؟"
        value={`من ${was.goodRate ?? 70}%`}
        example="إذا كانت أقل نسبة 70%: عميل استلم 8 طلبات من 10 نسبته 80% فتقييمه «جيد»، وعميل استلم 6 من 10 نسبته 60% فتقييمه «خطر»."
        affects="تقييم كل عميل، وما يلزم قبل تجهيز طلبه كما في الجدول. الطلب المرتجع يُحسب مستلمًا."
        section={flow('good', ['goodRate'])}
      >
        <div className="max-w-sm">{number('goodRate', 70, 'أقل نسبة استلام للعميل الجيد', '%', 'الأقل من هذه النسبة حتى 50% «خطر»، والأقل من 50% «خطر جدًا».', 100)}</div>
        <CardTable>
          <div className="divide-y divide-[var(--c-line)] text-xs border-b border-[var(--c-line)]">
            {TIER_RULES.map((r) => (
              <div key={r.tier} className="flex flex-wrap items-center gap-2 px-4 sm:px-5 py-2.5">
                <TierBadge tier={r.tier} compact />
                <span className="text-[var(--c-text)] flex-1 min-w-[12rem]">{r.rule}</span>
                <span className="text-[var(--c-brand)]">{tierTexts.action(r.tier)}</span>
              </div>
            ))}
          </div>
        </CardTable>
      </SettingsStep>

      <SettingsStep
        id="trusted"
        icon={ShieldCheck}
        title="العميل الموثوق"
        description="متى يُؤكَّد طلب العميل تلقائيًا دون رسالة أو مكالمة؟"
        value={`من ${saved.confirmation.trustedRate ?? 85}% بعد ${was.minDeliveredForTrusted ?? 3} طلبات`}
        example="إذا كانت أقل نسبة 85% وأقل عدد 3 طلبات: عميل استلم طلباته الثلاثة يصبح موثوقًا، وعميل استلم طلبين فقط لا يصبح موثوقًا قبل استلام الثالث."
        affects="تأكيد الطلب: طلب الموثوق يُؤكَّد تلقائيًا، إلا الطلب الكبير الذي يحتاج مكالمة."
        section={partsOf('trusted', { confirmation: ['trustedRate'], orderFlow: ['minDeliveredForTrusted'] })}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
          <Field label="أقل نسبة استلام للثقة" hint="إذا تُركت فارغة تكون 85%.">
            <UnitInput
              integer
              unit="%"
              value={trusted === undefined ? '' : String(trusted)}
              onChange={(v) => setDraft((d) => ({ ...d, confirmation: { ...d.confirmation, trustedRate: v === '' ? undefined : Math.min(Number(v), 100) } }))}
            />
          </Field>
          {number('minDeliveredForTrusted', 3, 'أقل عدد طلبات مستلمة للثقة', 'طلبات', 'لا يصبح العميل موثوقًا قبل استلام هذا العدد.')}
        </div>
      </SettingsStep>

      <SettingsStep
        id="refusals"
        icon={Ban}
        title="العميل كثير الرفض"
        description="بعد كم طلب مرفوض يصبح العميل خطرًا جدًا أو يُحظر؟"
        value={was.autoBlockRefusals ? `يُحظر بعد ${was.autoBlockRefusals} مرات` : 'الحظر التلقائي متوقف'}
        example="إذا كان «خطر جدًا» بعد رفض طلبين والحظر بعد 3: عميل رفض طلبين هذا الشهر يصبح «خطر جدًا»، وإذا رفض طلبًا ثالثًا يُحظر رقمه."
        affects="قبول الطلب: الرقم المحظور لا يستطيع الطلب من المتجر ما دام عدد طلباته المرفوضة ضمن الطلبات المحسوبة."
        section={flow('refusals', ['criticalRefusals30d', 'autoBlockRefusals'])}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
          {number('criticalRefusals30d', 2, 'خطر جدًا بعد رفض', 'مرات', 'خلال آخر 30 يومًا. اكتب 0 لإيقافه.', 100)}
          {number('autoBlockRefusals', 3, 'حظر تلقائي بعد رفض', 'مرات', 'من الطلبات التي يُحسب منها التقييم. اكتب 0 لإيقافه.', 100)}
        </div>
      </SettingsStep>

      <SettingsStep
        id="window"
        icon={CalendarRange}
        title="الطلبات التي يُحسب منها التقييم"
        description="كم طلبًا سابقًا يدخل في نسبة الاستلام؟"
        value={`أحدث ${was.rateWindowOrders ?? 10} خلال ${countWords(was.rateWindowMonths ?? 12, 'month', true)}`}
        example="إذا كان العدد 10 طلبات والمدة 12 شهرًا: طلب رفضه العميل قبل سنتين لا يُحسب عليه، فيتحسن تقييمه مع الوقت."
        affects="نسبة الاستلام، ومنها تقييم العميل الجيد والموثوق والخطر."
        section={flow('window', ['rateWindowOrders', 'rateWindowMonths'])}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
          {number('rateWindowOrders', 10, 'عدد الطلبات', 'طلبات', 'من 1 إلى 1000، من أحدث الطلبات المنتهية.')}
          {number('rateWindowMonths', 12, 'المدة', 'شهرًا', 'من 1 إلى 120. الأقدم منها لا يُحسب.')}
        </div>
      </SettingsStep>

      <SettingsStep
        id="platform"
        icon={Globe2}
        title="تقييم العميل على المنصة"
        description="ماذا يفعل المتجر مع رقم رفض طلبات كثيرة من متاجر أخرى على المنصة؟"
        value={RISKY_CHOICES.find((c) => c.id === (was.platformRisky ?? 'warn'))!.label}
        example="عميل جديد في المتجر، لكنه رفض 6 طلبات من 8 في متجرين آخرين: يظهر «خطر على المنصة» قبل شحن طلبه."
        affects="طلبات هذا الرقم في المتجر. التقييم بالأرقام فقط ودون أسماء المتاجر الأخرى."
        section={flow('platform', ['platformRisky'])}
      >
        <Chips label="العميل «خطر على المنصة»" options={RISKY_CHOICES} value={risky} onChange={(id) => setF({ platformRisky: id as OrderFlowSettings['platformRisky'] })} />
        <p className="text-xs text-[var(--c-text-2)]">{RISKY_HINTS[risky]}</p>
        <CardTable>
          <div className="divide-y divide-[var(--c-line)] text-xs border-b border-[var(--c-line)]">
            {PLATFORM_RULES.map((r) => (
              <div key={r.tier} className="flex flex-wrap items-center gap-2 px-4 sm:px-5 py-2.5">
                <PlatformBadge tier={r.tier} compact />
                <span className="text-[var(--c-text)] flex-1 min-w-[12rem]">{r.rule}</span>
              </div>
            ))}
          </div>
        </CardTable>
        <p className="text-xs text-[var(--c-text-2)]">
          يُحسب من أحدث 20 طلبًا شُحن للرقم خلال 12 شهرًا. الطلب الملغي قبل الشحن لا يُعد رفضًا، والرفض المسجل خطأً من المندوب لا يُحسب على المنصة.
        </p>
      </SettingsStep>
    </SettingsSteps>
  );
}
