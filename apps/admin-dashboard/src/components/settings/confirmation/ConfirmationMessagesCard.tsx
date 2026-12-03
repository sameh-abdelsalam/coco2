import React from 'react';
import { Info } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import type { StoreSettings } from '@/lib/settings-store';
import { SettingsCard } from '../SettingsCard';
import { MessageTemplates } from '../whatsapp/MessageTemplates';
import { Box, Bullets } from './confirmation-parts';

type Confirmation = StoreSettings['confirmation'];

/** Step 2: turn confirmation on, automatic sending, the number's sending limits and the message templates. */
export const ConfirmationMessagesCard: React.FC<{ c: Confirmation; set: (p: Partial<Confirmation>) => void; storeName: string; connected: boolean }> = ({
  c,
  set,
  storeName,
  connected,
}) => (
  <SettingsCard n={2} title="رسائل التأكيد" hint={connected ? 'شغّل التأكيد وحدد طريقة الإرسال.' : 'اربط الرقم أولًا لتستطيع تشغيل التأكيد.'}>
    <Switch
      checked={c.whatsappEnabled}
      onChange={(v) => set({ whatsappEnabled: v })}
      disabled={!connected}
      label="تأكيد الطلبات عبر واتساب"
      description="يصل للعميل الذي يطلب من المتجر رسالة، وبرد واحد (1) يتأكد الطلب."
      className="p-3 rounded-container bg-[#FFFFFF] border border-[#D4D4D4]"
    />
    <Switch
      checked={c.autoSend}
      onChange={(v) => set({ autoSend: v })}
      disabled={!connected}
      label="إرسال الرسالة تلقائيًا مع كل طلب جديد"
      description="إذا أوقفته فسترسل أنت من صفحة الطلب. تُرسل الرسائل واحدة تلو الأخرى بفاصل بسيط، ولا تُرسل أي رسالة لعميل لم يوافق عليها."
      className="p-3 rounded-container bg-[#FFFFFF] border border-[#D4D4D4]"
    />
    <Box title="حد الاستخدام لرقمك" icon={<Info className="w-4 h-4 text-[#000000] shrink-0 mt-0.5" />}>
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
            'رقمك قديم وعليه محادثات حقيقية، فنسمح لك بعدد رسائل أكبر دون فترة تسخين.',
            'حتى 30 رسالة في الساعة، وحتى 200 رسالة في اليوم.',
            'العميل الذي يضغط زر صفحة الشكر ويراسلك أولًا يصله الرد فورًا، ولا يُحتسب ذلك من الحد.',
            'الرسائل التي تزيد على الحد تنتظر وتُرسل لاحقًا، ويظهر الطلب باللون الأحمر عندك إذا تأخر أكثر من 15 دقيقة.',
          ]}
        />
      ) : (
        <p className="text-xs text-[#000000]">اختر في الخطوة 1 هل الرقم قديم أم جديد لتعرف حد الاستخدام.</p>
      )}
    </Box>
    <MessageTemplates c={c} set={set} storeName={storeName} />
  </SettingsCard>
);
