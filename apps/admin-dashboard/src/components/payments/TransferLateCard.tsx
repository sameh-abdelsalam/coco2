import { Wallet } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Chips, SectionActions } from '@/components/common/form';
import { CouponSelect } from '@/components/common/CouponSelect';
import { useSettingsDraft } from '@/lib/settings-draft';
import { currentUser } from '@/lib/api/session';
import type { WAMessages } from '@/lib/settings-store';

/**
 * The prepaid orders, store-wide (`waMessages.paymentDiscountId`, `waMessages.notPaid`): the code in
 * the transfer reminder and what happens when the amount does not arrive in time. It sits next to
 * the transfer channels, whose cards set the waiting time and the reminder (owner, 2026-12-17).
 */
export function TransferLateCard() {
  const { draft, setDraft, partOf } = useSettingsDraft();
  if (currentUser()?.role !== 'owner') return null;
  const m = draft.waMessages;
  const set = (p: Partial<WAMessages>) => setDraft((d) => ({ ...d, waMessages: { ...d.waMessages, ...p } }));
  return (
    <Card icon={Wallet} title="تأخر التحويل" description="كود الخصم في تذكير الدفع، وما يحدث للطلب المدفوع مقدمًا إذا لم يصل المبلغ قبل انتهاء المهلة.">
      <CouponSelect
        label="كود خصم مع تذكير الدفع"
        value={m.paymentDiscountId}
        onChange={(id) => set({ paymentDiscountId: id })}
        hint="يظهر في التذكير بقيمته مع زر نسخ الكود. رسالة الكود تُحسب رسالة تسويق."
      />
      <Chips
        label="إذا لم يصل المبلغ قبل الموعد"
        options={[
          { id: '', label: 'يظهر الطلب في «يحتاج إجراء» مع السبب' },
          { id: 'cancel', label: 'يُلغى الطلب تلقائيًا' },
        ]}
        value={m.notPaid ?? ''}
        onChange={(id) => set({ notPaid: id as WAMessages['notPaid'] })}
      />
      <SectionActions saveLabel="حفظ تأخر التحويل" section={partOf('waMessages')('transfer-late', ['paymentDiscountId', 'notPaid'])} />
    </Card>
  );
}
