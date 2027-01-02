import { Clock, Hourglass, Timer } from 'lucide-react';
import { Chips, Field, UnitInput } from '@/components/common/form';
import { CouponSelect } from '@/components/common/CouponSelect';
import { NeedsConnection } from '@/components/common/NeedsConnection';
import { SettingsStep, SettingsSteps } from '@/components/common/SettingsSteps';
import { WaitInput } from '@/components/common/WaitInput';
import { useMethodSettings } from '@/components/payments/use-method-settings';
import { Collapse } from '@/components/ui/collapse';
import { Switch } from '@/components/ui/switch';
import { currentUser } from '@/lib/api/session';
import { COCO_PAY_ID } from '@/lib/coco-pay';
import { useCollection } from '@/lib/collection';
import { integrationsStore, type Integration } from '@/lib/integrations-store';
import { useCocoPayNeed, useWhatsAppNeed } from '@/lib/needs';
import { validateWait } from '@/lib/payment-prepay';
import { useSettingsDraft } from '@/lib/settings-draft';
import type { WAMessages } from '@/lib/settings-store';

/** Settings > Transfer times: how long an order waits, the one reminder, and what a late transfer does. */
export function TransferTimesPage() {
  const [apps] = useCollection(integrationsStore);
  const need = useCocoPayNeed('account', 'ضبط مواعيد التحويل');
  return (
    <SettingsSteps team need={need}>
      <WaitCard app={apps.find((a) => a.id === COCO_PAY_ID)!} />
      {/* These are store settings, which only the owner saves. */}
      {currentUser()?.role === 'owner' && <LateCards />}
    </SettingsSteps>
  );
}

function WaitCard({ app }: { app: Integration }) {
  const { draft, set, errors, step } = useMethodSettings(app);
  const reminder = useWhatsAppNeed('إرسال تذكير الدفع', ['payment_reminder', 'payment_reminder_code']);
  const { wait } = draft;
  const setWait = (p: Partial<typeof wait>) => set({ wait: { ...wait, ...p } });
  return (
    <SettingsStep
      id="wait"
      icon={Clock}
      title="مهلة التحويل والتذكير"
      description="كم دقيقة ينتظر الطلب وصول التحويل؟ وهل يُذكَّر العميل؟"
      example="طلب الساعة 8:00 PM ومهلته 60 دقيقة وتذكيره بعد 30 دقيقة: يصل التذكير 8:30 PM، وينتهي انتظار التحويل 9:00 PM."
      affects="الطلبات الجديدة المدفوعة بالتحويل."
      section={step('wait', ['wait'], () => validateWait(wait))}
    >
      <Field error={errors.timeoutMinutes} label="مهلة التحويل" hint="بعدها يظهر الطلب كتحويل لم يصل. من دقيقة إلى 60 دقيقة.">
        <UnitInput value={wait.timeoutMinutes ? String(wait.timeoutMinutes) : ''} onChange={(v) => setWait({ timeoutMinutes: Number(v) || 0 })} unit="دقيقة" integer />
      </Field>
      <NeedsConnection need={reminder}>
        <Switch
          checked={wait.reminderAuto}
          onChange={(v) => setWait({ reminderAuto: v })}
          label="تذكير تلقائي بالتحويل"
          description="رسالة واتساب واحدة تُذكّر العميل بإتمام التحويل إذا تأخر."
          className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
        />
        <Collapse open={wait.reminderAuto}>
          <WaitInput
            label="يُرسل تذكير الدفع بعد"
            hint="من بداية مهلة التحويل. إذا جاء بعد انتهائها يُرسل الرابط نفسه بمهلة جديدة."
            error={errors.reminderMinutes}
            value={wait.reminderMinutes}
            base="minute"
            units={['minute', 'hour']}
            onChange={(reminderMinutes) => setWait({ reminderMinutes })}
          />
        </Collapse>
      </NeedsConnection>
    </SettingsStep>
  );
}

const DEFAULT_MINUTES = 10;

/** A transfer that did not arrive in time (`waMessages.notPaid`, `paymentDiscountId`), and the payment page's countdown (`payMinutes`). */
function LateCards() {
  const { draft, setDraft, errors, show, partOf } = useSettingsDraft();
  const coupon = useWhatsAppNeed('إرسال كود خصم مع تذكير الدفع', ['payment_reminder_code']);
  const m = draft.waMessages;
  const set = (p: Partial<WAMessages>) => setDraft((d) => ({ ...d, waMessages: { ...d.waMessages, ...p } }));
  const minutes = m.payMinutes ?? DEFAULT_MINUTES;
  return (
    <>
      <SettingsStep
        id="late"
        icon={Hourglass}
        title="تأخر التحويل"
        description="ماذا يحدث للطلب إذا لم يصل المبلغ قبل انتهاء المهلة؟"
        example="عميل اختار التحويل ثم لم يحوّل: إما أن يظهر طلبه في «يحتاج إجراء» للاتصال به، أو يُلغى وتعود قطعه إلى المخزون."
        affects="كل الطلبات المدفوعة مقدمًا بالتحويل."
        section={partOf('waMessages')('transfer-late', ['paymentDiscountId', 'notPaid'])}
      >
        <Chips
          label="إذا لم يصل المبلغ قبل الموعد"
          options={[
            { id: '', label: 'يظهر الطلب في «يحتاج إجراء» مع السبب' },
            { id: 'cancel', label: 'يُلغى الطلب تلقائيًا' },
          ]}
          value={m.notPaid ?? ''}
          onChange={(id) => set({ notPaid: id as WAMessages['notPaid'] })}
        />
        <NeedsConnection need={coupon}>
          <CouponSelect
            label="كود خصم مع تذكير الدفع (اختياري)"
            value={m.paymentDiscountId}
            onChange={(id) => set({ paymentDiscountId: id || undefined })}
            hint="يظهر في التذكير بقيمته مع زر نسخ الكود. رسالة الكود تُحسب رسالة تسويق."
          />
        </NeedsConnection>
      </SettingsStep>
      <SettingsStep
        id="pay-page"
        icon={Timer}
        title="عدّاد صفحة الدفع"
        description="كم دقيقة تنتظر صفحة الدفع وصول التحويل قبل أن تعرض على العميل إعادة المحاولة؟"
        example="فتح العميل الصفحة ولم يتأكد دفعه خلال العدّاد: تظهر له «إعادة المحاولة» و«تواصل مع المتجر للتأكيد». إذا وصلت الرسالة بعدها يتأكد الطلب أيضًا."
        affects="ما يراه العميل في صفحة الدفع فقط. مهلة التحويل للطلب نفسه من البطاقة الأولى في هذه الصفحة."
        section={partOf('waMessages')('pay-page', ['payMinutes'], () => show(minutes >= 1 && minutes <= 60 ? {} : { payMinutes: 'اكتب من دقيقة إلى 60 دقيقة.' }))}
      >
        <Field label="مدة العدّاد" error={errors.payMinutes}>
          <UnitInput integer unit="دقيقة" value={minutes ? String(minutes) : ''} onChange={(v) => set({ payMinutes: Number(v) || 0 })} />
        </Field>
      </SettingsStep>
    </>
  );
}
