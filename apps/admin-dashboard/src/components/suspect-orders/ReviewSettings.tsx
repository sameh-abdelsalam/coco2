import { ShieldAlert } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Collapse } from '@/components/ui/collapse';
import { Switch } from '@/components/ui/switch';
import { Field, SectionActions, UnitInput } from '@/components/common/form';
import { currentUser } from '@/lib/api/session';
import { useSettingsDraft } from '@/lib/settings-draft';
import type { OrderFlowSettings } from '@/lib/settings-store';

/** What the store holds for review and for how long (`orderFlow.review*`, read by orders/review.go). */
export function ReviewSettings() {
  const { draft, setDraft, partOf } = useSettingsDraft();
  const f = draft.orderFlow;
  const set = (p: Partial<OrderFlowSettings>) => setDraft((d) => ({ ...d, orderFlow: { ...d.orderFlow, ...p } }));
  const on = f.reviewOn ?? true;
  return (
    <Card icon={ShieldAlert} title="مراجعة الطلبات" description="ما يُراجع من طلبات المتجر قبل تأكيده. لا يُرفض أي طلب بسبب المراجعة، والعميل الموثوق والجيد لا تُراجع طلباته.">
      {currentUser()?.role !== 'owner' ? (
        <p className="text-xs text-[var(--c-text-2)]">هذه الإعدادات متاحة لمالك المتجر فقط.</p>
      ) : (
        <>
          <Switch checked={on} onChange={(v) => set({ reviewOn: v })} label="مراجعة الطلبات المشكوك فيها" description="عند الإيقاف يبدأ تأكيد كل طلب فور وصوله." />
          <Collapse open={on}>
            <div className="space-y-3">
              <Switch
                checked={f.reviewDuplicates ?? true}
                onChange={(v) => set({ reviewDuplicates: v })}
                label="مراجعة الطلب المكرر"
                description="طلب ثانٍ من نفس الرقم وبنفس المنتجات خلال 24 ساعة."
              />
              <Switch
                checked={f.reviewFlood ?? true}
                onChange={(v) => set({ reviewFlood: v })}
                label="مراجعة موجات الطلبات غير المعتادة"
                description="عدد كبير ومفاجئ من الطلبات المتشابهة من أرقام جديدة خلال 10 دقائق. تبقى هذه الطلبات قيد المراجعة حتى يُتخذ قرار، ولا تُرسل لها رسائل تأكيد."
              />
              <Field label="مدة المراجعة" hint="من 1 إلى 72 ساعة. بعدها يبدأ تأكيد الطلب تلقائيًا إذا لم يُتخذ قرار." className="max-w-sm">
                <UnitInput integer unit="ساعة" value={String(f.reviewHours ?? 2)} onChange={(v) => set({ reviewHours: Number(v) || 0 })} />
              </Field>
            </div>
          </Collapse>
          <SectionActions saveLabel="حفظ إعدادات المراجعة" section={partOf('orderFlow')('review', ['reviewOn', 'reviewDuplicates', 'reviewFlood', 'reviewHours'])} />
        </>
      )}
    </Card>
  );
}
