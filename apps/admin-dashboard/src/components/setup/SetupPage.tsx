import { startTransition, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Boxes, CheckCircle2, CreditCard, MessageSquareCheck, Palette, PlugZap, ShieldAlert, ShoppingCart, Store, Truck, UsersRound, type LucideIcon } from 'lucide-react';
import { SideTabs } from '@/components/common/SideTabs';
import { StatusNote } from '@/components/data-table/status-note';
import { Card } from '@/components/ui/card';
import { STEP_MOVE } from '@/hooks/use-page-key';
import { saveSetup } from '@/lib/api/settings-api';
import { notify } from '@/lib/notify';
import { NEEDED, SETUP_STEPS, type SetupStep } from '@/lib/setup';
import { hasUnsaved } from '@/lib/unsaved';
import { STEP_CONTENT } from './setup-content';
import { useSetup } from './use-setup';

/** What each step is, and why the merchant needs it. */
const STEPS: Record<SetupStep, { label: string; icon: LucideIcon; why: string }> = {
  store: { label: 'بيانات المتجر', icon: Store, why: 'الاسم والشعار ورقم التواصل أول ما يراه عميلك، ورابط المتجر هو ما ترسله إليه.' },
  products: { label: 'المنتجات', icon: Boxes, why: 'لا يشتري العميل قبل إضافة منتج واحد منشور على الأقل. ابدأ بأكثر منتجاتك مبيعًا، والباقي في أي وقت.' },
  shipping: { label: 'الشحن وأسعاره', icon: Truck, why: 'أضف شركة الشحن التي تتعامل معها، ثم اكتب سعر كل محافظة. المحافظة التي بلا سعر لا يمكن الطلب منها.' },
  payments: { label: 'طرق الدفع', icon: CreditCard, why: 'فعّل الدفع عند الاستلام ليطلب العميل دون تحويل، وأضف التحويل لمن يريد الدفع مقدمًا.' },
  confirmation: { label: 'تأكيد الطلبات على واتساب', icon: MessageSquareCheck, why: 'رسالة تسأل العميل عن طلبه قبل شحنه، فلا تدفع شحن طلب لا يريده صاحبه.' },
  customers: { label: 'العملاء والطلبات الوهمية', icon: ShieldAlert, why: 'متى يُعد العميل موثوقًا، وأي طلب يُراجع قبل شحنه، وكم يومًا يُقبل المرتجع. القيم الحالية مناسبة كبداية.' },
  channels: { label: 'القنوات والإعلانات', icon: PlugZap, why: 'اربط صفحاتك ومنصات إعلاناتك لتصلك الرسائل هنا، وتعرف أي إعلان يجلب طلبات حقيقية.' },
  carts: { label: 'السلات المتروكة', icon: ShoppingCart, why: 'رسالة تذكّر من أضاف منتجًا ولم يكمل الطلب.' },
  design: { label: 'تصميم المتجر', icon: Palette, why: 'متجرك يعمل بتصميم جاهز. غيّره وقتما تشاء.' },
  account: { label: 'الفريق والحماية', icon: UsersRound, why: 'أضف من يعمل معك بصلاحيات محددة، واحمِ العمليات الحساسة، واختر اشتراكك.' },
};

const btn =
  'motion-micro motion-press inline-flex items-center justify-center px-4 h-9 rounded-control text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const plain = `${btn} border border-[var(--c-line-strong)] bg-[var(--c-surface)] text-[var(--c-text)] hover:bg-[var(--c-brand-soft)]`;
const brand = `${btn} bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)]`;

/**
 * The guided setup of a new store (owner, 2026-12-25): every setting of the platform step by step,
 * from the most to the least needed. Each step shows the same settings its own page shows, so
 * nothing is kept twice, and any step can be left for later.
 */
export function SetupPage({ step }: { step?: string }) {
  const navigate = useNavigate();
  const { state, left } = useSetup();
  const [saving, setSaving] = useState(false);
  const asked = SETUP_STEPS.find((s) => s === step);
  const active = asked ?? left[0] ?? SETUP_STEPS[0];
  const at = SETUP_STEPS.indexOf(active);
  const last = at === SETUP_STEPS.length - 1;
  const { label, icon, why } = STEPS[active];
  const Content = STEP_CONTENT[active];
  const missing = NEEDED.filter((s) => left.includes(s));

  const save = async (next: Partial<typeof state>) => {
    setSaving(true);
    const error = await saveSetup({ ...state, ...next });
    setSaving(false);
    if (error) notify.error('تعذّر الحفظ', { description: error });
    return !error;
  };
  /** An edit typed and not saved would be lost by leaving the step. */
  const mayLeave = () => {
    if (!hasUnsaved()) return true;
    notify.warning('توجد تعديلات لم تُحفظ', { description: 'اضغط «حفظ» في الجزء المفتوح أو «إلغاء»، ثم انتقل.' });
    return false;
  };
  const go = (to: SetupStep) => startTransition(() => void navigate(`/setup/${to}`, STEP_MOVE));
  const next = async () => {
    if (!mayLeave()) return;
    if (!state.reviewed.includes(active) && !(await save({ reviewed: [...state.reviewed, active] }))) return;
    if (!last) return go(SETUP_STEPS[at + 1]);
    if (missing.length) {
      notify.warning('بقيت خطوات لاستقبال الطلبات', { description: missing.map((s) => STEPS[s].label).join('، ') });
      return go(missing[0]);
    }
    notify.success('متجرك جاهز لاستقبال الطلبات');
    void navigate('/');
  };

  // The open step is in the address, so a save that completes it never takes the merchant out of it.
  if (!asked) return <Navigate to={`/setup/${active}`} replace {...STEP_MOVE} />;
  return (
    <SideTabs
      mayLeave={mayLeave}
      base="setup"
      label="خطوات تجهيز المتجر"
      active={active}
      head={
        <Card
          icon={icon}
          title={label}
          description={why}
          aside={
            <StatusNote
              tone={left.includes(active) ? 'waiting' : 'success'}
              text={left.includes(active) ? (NEEDED.includes(active) ? 'مطلوبة لاستقبال الطلبات' : 'لم تكتمل بعد') : 'تمت'}
            />
          }
        >
          <div className="space-y-1.5">
            <p className="text-xs text-[var(--c-text-2)]">
              اكتملت {SETUP_STEPS.length - left.length} من {SETUP_STEPS.length} خطوات.
              {missing.length > 0 && ` لاستقبال الطلبات ينقص: ${missing.map((s) => STEPS[s].label).join('، ')}.`}
            </p>
            <progress className="block w-full h-1.5 accent-[var(--c-brand)]" max={SETUP_STEPS.length} value={SETUP_STEPS.length - left.length} aria-label="تقدم تجهيز المتجر" />
          </div>
          <button type="button" className={plain} disabled={saving} onClick={() => void save({ hidden: !state.hidden })}>
            {state.hidden ? 'فتح هذه الصفحة عند دخول لوحة التحكم' : 'عدم فتح هذه الصفحة تلقائيًا'}
          </button>
        </Card>
      }
      tabs={SETUP_STEPS.map((id) => ({
        id,
        label: STEPS[id].label,
        icon: left.includes(id) ? STEPS[id].icon : CheckCircle2,
        hint: !left.includes(id) ? 'تمت' : NEEDED.includes(id) ? 'مطلوبة لاستقبال الطلبات' : 'لم تكتمل بعد',
      }))}
    >
      <Content />

      <div className="flex items-center justify-between gap-2 border-t border-[var(--c-line)] pt-3">
        <button type="button" className={plain} disabled={at === 0} onClick={() => mayLeave() && go(SETUP_STEPS[at - 1])}>
          السابق
        </button>
        <button type="button" className={brand} disabled={saving} onClick={() => void next()}>
          {last ? 'إنهاء' : left.includes(active) && NEEDED.includes(active) ? 'لاحقًا، الخطوة التالية' : 'التالي'}
        </button>
      </div>
    </SideTabs>
  );
}
