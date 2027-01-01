import { Timer } from 'lucide-react';
import { Field, UnitInput } from '@/components/common/form';
import { SettingsStep } from '@/components/common/SettingsSteps';
import { useSettingsDraft } from '@/lib/settings-draft';
import { currentUser } from '@/lib/api/session';
import { countWords } from '@/lib/count-words';

const DEFAULT_MINUTES = 10;

/** The countdown on the customer's payment page (`waMessages.payMinutes`), one for both methods. */
export function PayPageCard() {
  const { saved, draft, setDraft, errors, show, partOf } = useSettingsDraft();
  if (currentUser()?.role !== 'owner') return null;
  const minutes = draft.waMessages.payMinutes ?? DEFAULT_MINUTES;
  return (
    <SettingsStep
      id="pay-page"
      icon={Timer}
      title="عدّاد صفحة الدفع"
      description="كم دقيقة تنتظر صفحة الدفع وصول التحويل قبل أن تعرض على العميل إعادة المحاولة؟"
      value={countWords(saved.waMessages.payMinutes ?? DEFAULT_MINUTES, 'minute')}
      example="فتح العميل الصفحة ولم يتأكد دفعه خلال العدّاد: تظهر له «إعادة المحاولة» و«تواصل مع المتجر للتأكيد». إذا وصلت الرسالة بعدها يتأكد الطلب أيضًا."
      affects="ما يراه العميل في صفحة الدفع فقط. مهلة التحويل للطلب نفسه من إعدادات كل طريقة."
      section={partOf('waMessages')('pay-page', ['payMinutes'], () => show(minutes >= 1 && minutes <= 60 ? {} : { payMinutes: 'اكتب من دقيقة إلى 60 دقيقة.' }))}
    >
      <Field label="مدة العدّاد" error={errors.payMinutes} className="max-w-xs">
        <UnitInput
          integer
          unit="دقيقة"
          value={minutes ? String(minutes) : ''}
          onChange={(v) => setDraft((d) => ({ ...d, waMessages: { ...d.waMessages, payMinutes: Number(v) || 0 } }))}
        />
      </Field>
    </SettingsStep>
  );
}
