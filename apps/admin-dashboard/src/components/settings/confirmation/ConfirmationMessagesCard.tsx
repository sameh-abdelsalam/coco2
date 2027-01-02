import { Info, MessageSquare } from 'lucide-react';
import { SettingsStep } from '@/components/common/SettingsSteps';
import { Switch } from '@/components/ui/switch';
import { useWhatsAppNeed } from '@/lib/needs';
import { useSettingsDraft } from '@/lib/settings-draft';
import type { StoreSettings } from '@/lib/settings-store';
import { MessageTemplates } from '../whatsapp/MessageTemplates';
import { Box, Bullets } from './confirmation-parts';

const box = 'p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]';

/** Whether the customer is asked to confirm on WhatsApp, and whether by itself. `official`: Meta's number sends (the quick link has its own limits and texts). */
export function ConfirmationMessagesStep({ official }: { official: boolean }) {
  const { draft, setDraft, partOf } = useSettingsDraft();
  const c = draft.confirmation;
  const set = (p: Partial<StoreSettings['confirmation']>) => setDraft((d) => ({ ...d, confirmation: { ...d.confirmation, ...p } }));
  const need = useWhatsAppNeed('إرسال رسائل التأكيد', ['order_confirm', 'order_confirm_pay']);
  return (
    <SettingsStep
      id="messages"
      icon={MessageSquare}
      title="رسائل التأكيد"
      description="هل يصل للعميل طلب تأكيد على واتساب؟ ومتى يُرسل؟"
      example="عميل طلب من المتجر، فتصله رسالة بتفاصيل الطلب، ويضغط «تأكيد الطلب» فيصبح الطلب جاهزًا للتجهيز."
      affects="كل طلب جديد من المتجر. عند الإيقاف يؤكد المتجر الطلبات بنفسه من صفحة الطلب."
      section={partOf('confirmation')('messages', ['whatsappEnabled', 'autoSend'])}
      need={need}
    >
      <Switch checked={c.whatsappEnabled} onChange={(v) => set({ whatsappEnabled: v })} label="تأكيد الطلبات عبر واتساب" className={box} />
      <Switch
        checked={c.autoSend}
        onChange={(v) => set({ autoSend: v })}
        label="إرسال الرسالة تلقائيًا مع كل طلب جديد"
        description="عند إيقافه تُرسل الرسالة من صفحة الطلب. ولا تُرسل أي رسالة لعميل لم يوافق عليها."
        className={box}
      />
      {!official && (
        <Box title="حد الاستخدام لرقمك" icon={<Info className="w-4 h-4 text-[var(--c-brand)] shrink-0 mt-0.5" />}>
          {c.numberAge === 'new' ? (
            <Bullets
              items={[
                'الرقم الجديد يبدأ بفترة تسخين: 20 رسالة في اليوم، ثم يزيد العدد تلقائيًا على مدى أسبوع.',
                'العميل الذي يضغط زر صفحة الشكر ويراسلك أولًا يصله الرد فورًا، ولا يُحتسب ذلك من الحد.',
                'الرسائل التي تزيد على الحد تنتظر وتُرسل لاحقًا، ويظهر الطلب باللون الأحمر عندك إذا تأخر أكثر من 15 دقيقة.',
              ]}
            />
          ) : c.numberAge === 'old' ? (
            <Bullets
              items={[
                'رقمك قديم وعليه محادثات حقيقية، فيُسمح له بعدد رسائل أكبر دون فترة تسخين.',
                'حتى 30 رسالة في الساعة، وحتى 200 رسالة في اليوم.',
                'العميل الذي يضغط زر صفحة الشكر ويراسلك أولًا يصله الرد فورًا، ولا يُحتسب ذلك من الحد.',
                'الرسائل التي تزيد على الحد تنتظر وتُرسل لاحقًا، ويظهر الطلب باللون الأحمر عندك إذا تأخر أكثر من 15 دقيقة.',
              ]}
            />
          ) : (
            <p className="text-xs text-[var(--c-text-2)]">اختر في «ربط رقم واتساب» هل الرقم قديم أم جديد لتعرف حد الاستخدام.</p>
          )}
        </Box>
      )}
      {!official && <MessageTemplates storeName={draft.store.name} official={official} />}
    </SettingsStep>
  );
}
