import { waitWords } from '@/lib/wait-words';
import { Copy, ShieldAlert, Waves } from 'lucide-react';
import { Collapse } from '@/components/ui/collapse';
import { Switch } from '@/components/ui/switch';
import { WaitInput } from '@/components/common/WaitInput';
import { SettingsStep, SettingsSteps } from '@/components/common/SettingsSteps';
import { useSettingsDraft } from '@/lib/settings-draft';
import type { OrderFlowSettings } from '@/lib/settings-store';

/** What the store holds for review and for how long (`orderFlow.review*`, read by orders/review.go). */
export function ReviewSettings() {
  const { saved, draft, setDraft, partOf } = useSettingsDraft();
  const f = draft.orderFlow;
  const set = (p: Partial<OrderFlowSettings>) => setDraft((d) => ({ ...d, orderFlow: { ...d.orderFlow, ...p } }));
  const section = partOf('orderFlow');
  // The two others work only while the review is on, as saved.
  const need =
    (saved.orderFlow.reviewOn ?? true)
      ? undefined
      : { text: 'يجب تشغيل «مراجعة الطلبات» وحفظها أولًا للتمكن من ضبط هذا الاختيار.', to: '/settings/calls?step=review', label: 'مراجعة الطلبات' };
  return (
    <SettingsSteps>
      <SettingsStep
        id="review"
        icon={ShieldAlert}
        title="مراجعة الطلبات"
        description="هل يتوقف الطلب المشكوك فيه للمراجعة قبل تأكيده؟"
        example={`طلب باسم وعنوان عشوائيين يتوقف للمراجعة. إذا لم يُتخذ قرار بعد ${waitWords(f.reviewHours ?? 2, 'hour')} يبدأ تأكيده تلقائيًا.`}
        affects="بدء تأكيد الطلب فقط. لا يُرفض أي طلب بسبب المراجعة، ولا تُراجع طلبات العميل الموثوق والجيد."
        section={section('review', ['reviewOn', 'reviewHours'])}
      >
        <Switch checked={f.reviewOn ?? true} onChange={(v) => set({ reviewOn: v })} label="مراجعة الطلبات المشكوك فيها" description="عند الإيقاف يبدأ تأكيد كل طلب فور وصوله." />
        <Collapse open={f.reviewOn ?? true}>
          <WaitInput
            label="مدة المراجعة"
            hint="من ساعة واحدة إلى 3 أيام."
            value={f.reviewHours ?? 2}
            base="hour"
            units={['hour', 'day']}
            onChange={(reviewHours) => set({ reviewHours })}
          />
        </Collapse>
      </SettingsStep>
      <SettingsStep
        id="duplicates"
        icon={Copy}
        title="الطلب المكرر"
        description="هل يُراجع الطلب الثاني من نفس الرقم وبنفس المنتجات خلال 24 ساعة؟"
        example="عميل ضغط على زر الطلب مرتين فوصل طلبان متطابقان: الأول يكمل، والثاني ينتظر القرار."
        affects="الطلب الثاني فقط. الطلب بمنتجات مختلفة لا يُعد مكررًا."
        section={section('duplicates', ['reviewDuplicates'])}
        need={need}
      >
        <Switch checked={f.reviewDuplicates ?? true} onChange={(v) => set({ reviewDuplicates: v })} label="مراجعة الطلب المكرر" />
      </SettingsStep>
      <SettingsStep
        id="flood"
        icon={Waves}
        title="موجات الطلبات غير المعتادة"
        description="هل تُراجع الطلبات الكثيرة المتشابهة التي تصل فجأة من أرقام جديدة؟"
        example="متجر يصله 20 طلبًا في اليوم، ثم وصله 40 طلبًا متشابهًا خلال 10 دقائق من أرقام جديدة: تتوقف هذه الطلبات للمراجعة."
        affects="طلبات الموجة فقط: تبقى قيد المراجعة حتى يُتخذ قرار، ولا تُرسل لها رسائل تأكيد."
        section={section('flood', ['reviewFlood'])}
        need={need}
      >
        <Switch checked={f.reviewFlood ?? true} onChange={(v) => set({ reviewFlood: v })} label="مراجعة موجات الطلبات" />
      </SettingsStep>
    </SettingsSteps>
  );
}
