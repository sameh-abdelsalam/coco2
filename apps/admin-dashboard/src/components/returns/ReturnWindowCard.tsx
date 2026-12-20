import { Undo2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Field, SectionActions, inputCls, integerDigits } from '@/components/common/form';
import { useSettingsDraft } from '@/lib/settings-draft';

/** The return window (`orderFlow.returnWindowDays`): older cases show a warning in the return wizard. */
export function ReturnWindowCard() {
  const { draft, setDraft, partOf } = useSettingsDraft();
  return (
    <Card icon={Undo2} title="مدة المرتجع" description="بعد هذه المدة من التوصيل يظهر تنبيه عند تسجيل مرتجع أو استبدال.">
      <Field label="مدة المرتجع المسموحة" hint="اكتب 0 لعدم تحديد مدة." className="max-w-xs">
        <div className="relative">
          <input
            value={String(draft.orderFlow.returnWindowDays)}
            onChange={(e) => setDraft((d) => ({ ...d, orderFlow: { ...d.orderFlow, returnWindowDays: Number(integerDigits(e.target.value)) || 0 } }))}
            inputMode="numeric"
            className={`${inputCls} pl-12`}
          />
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[var(--c-text-2)]">يوم</span>
        </div>
      </Field>
      <SectionActions saveLabel="حفظ مدة المرتجع" section={partOf('orderFlow')('returns', ['returnWindowDays'])} />
    </Card>
  );
}
