import { SettingsStep } from '@/components/common/SettingsSteps';
import type { Section } from '@/lib/section-save';
import React from 'react';
import { Info, MessageSquare } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import type { StoreSettings } from '@/lib/settings-store';
import { MessageTemplates } from '../whatsapp/MessageTemplates';
import { Box, Bullets } from './confirmation-parts';

type Confirmation = StoreSettings['confirmation'];

/** Step 2: turn confirmation on, automatic sending, the number's sending limits and the message templates. */
export const ConfirmationMessagesCard: React.FC<{
  c: Confirmation;
  /** What the server holds, for the closed head. */
  was: Confirmation;
  set: (p: Partial<Confirmation>) => void;
  storeName: string;
  connected: boolean;
  /** The official (Meta) way sends: no daily limit, the request goes as an approved template. */
  official: boolean;
  section: Section;
}> = ({ c, was, set, storeName, connected, official, section }) => (
  <SettingsStep
    id="messages"
    icon={MessageSquare}
    title="رسائل التأكيد"
    description={connected ? 'هل يصل للعميل طلب تأكيد على واتساب؟ ومتى يُرسل؟' : 'اربط الرقم أولًا لتشغيل التأكيد.'}
    value={!was.whatsappEnabled ? 'متوقفة' : was.autoSend ? 'تُرسل تلقائيًا' : 'تُرسل يدويًا'}
    example="عميل طلب من المتجر، فتصله رسالة بتفاصيل الطلب، ويضغط «تأكيد الطلب» فيصبح الطلب جاهزًا للتجهيز."
    affects="كل طلب جديد من المتجر. عند الإيقاف يؤكد المتجر الطلبات بنفسه من صفحة الطلب."
    section={section}
  >
    <Switch
      checked={c.whatsappEnabled}
      onChange={(v) => set({ whatsappEnabled: v })}
      disabled={!connected}
      label="تأكيد الطلبات عبر واتساب"
      className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
    />
    <Switch
      checked={c.autoSend}
      onChange={(v) => set({ autoSend: v })}
      disabled={!connected}
      label="إرسال الرسالة تلقائيًا مع كل طلب جديد"
      description="عند إيقافه تُرسل الرسالة من صفحة الطلب. تُرسل الرسائل واحدة تلو الأخرى بفاصل بسيط، ولا تُرسل أي رسالة لعميل لم يوافق عليها."
      className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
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
    {!official && <MessageTemplates storeName={storeName} official={official} />}
  </SettingsStep>
);
