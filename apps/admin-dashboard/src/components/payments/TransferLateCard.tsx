import { Hourglass } from 'lucide-react';
import { Chips } from '@/components/common/form';
import { CouponSelect } from '@/components/common/CouponSelect';
import { SettingsStep } from '@/components/common/SettingsSteps';
import { useSettingsDraft } from '@/lib/settings-draft';
import { currentUser } from '@/lib/api/session';
import type { WAMessages } from '@/lib/settings-store';

/**
 * The prepaid orders, store-wide (`waMessages.paymentDiscountId`, `waMessages.notPaid`): the code in
 * the transfer reminder and what happens when the amount does not arrive in time. It is on
 * CoCo Pay's page because it is one choice for both methods, whose own pages set the waiting time and
 * the reminder.
 */
export function TransferLateCard() {
  const { saved, draft, setDraft, partOf } = useSettingsDraft();
  if (currentUser()?.role !== 'owner') return null;
  const m = draft.waMessages;
  const set = (p: Partial<WAMessages>) => setDraft((d) => ({ ...d, waMessages: { ...d.waMessages, ...p } }));
  return (
    <SettingsStep
      id="late"
      icon={Hourglass}
      title="تأخر التحويل"
      description="ماذا يحدث للطلب إذا لم يصل المبلغ قبل انتهاء المهلة؟"
      value={saved.waMessages.notPaid === 'cancel' ? 'يُلغى الطلب' : 'ينتظر القرار'}
      example="عميل اختار التحويل ثم لم يحوّل: إما أن يظهر طلبه في «يحتاج إجراء» للاتصال به، أو يُلغى وتعود قطعه إلى المخزون."
      affects="كل الطلبات المدفوعة مقدمًا بالتحويل، على فودافون كاش وانستا باي معًا."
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
      <CouponSelect
        label="كود خصم مع تذكير الدفع (اختياري)"
        value={m.paymentDiscountId}
        onChange={(id) => set({ paymentDiscountId: id })}
        hint="يظهر في التذكير بقيمته مع زر نسخ الكود. رسالة الكود تُحسب رسالة تسويق."
      />
    </SettingsStep>
  );
}
