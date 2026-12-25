import { countWords } from '@/lib/count-words';
import { Undo2 } from 'lucide-react';
import { Field, UnitInput } from '@/components/common/form';
import { SettingsStep, SettingsSteps } from '@/components/common/SettingsSteps';
import { useSettingsDraft } from '@/lib/settings-draft';

/** The return window (`orderFlow.returnWindowDays`): older cases show a warning in the return wizard. */
export function ReturnWindowCard() {
  const { saved, draft, setDraft, partOf } = useSettingsDraft();
  const now = saved.orderFlow.returnWindowDays;
  return (
    <SettingsSteps first="window">
      <SettingsStep
        id="window"
        icon={Undo2}
        title="مدة المرتجع والاستبدال"
        description="كم يومًا بعد التوصيل يُقبل المرتجع أو الاستبدال؟"
        value={now ? countWords(now, 'day') : 'بدون مدة'}
        example="إذا كانت المدة 14 يومًا وتم توصيل الطلب قبل 20 يومًا، يظهر تنبيه بتجاوز المدة عند تسجيل المرتجع."
        affects="تسجيل المرتجع والاستبدال من لوحة التحكم. يظهر تنبيه فقط، ويمكن إكمال التسجيل."
        section={partOf('orderFlow')('returns', ['returnWindowDays'])}
      >
        <Field label="المدة المسموحة" hint="اكتب 0 لعدم تحديد مدة." className="max-w-sm">
          <UnitInput
            integer
            unit="يوم"
            value={String(draft.orderFlow.returnWindowDays)}
            onChange={(v) => setDraft((d) => ({ ...d, orderFlow: { ...d.orderFlow, returnWindowDays: Number(v) || 0 } }))}
          />
        </Field>
      </SettingsStep>
    </SettingsSteps>
  );
}
