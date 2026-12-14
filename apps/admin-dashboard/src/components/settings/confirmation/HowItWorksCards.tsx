import { CircleHelp, TriangleAlert } from 'lucide-react';
import React from 'react';
import { Card } from '@/components/ui/card';
import { Bubble, Bullets } from './confirmation-parts';

/** Step 3: the three steps the customer sees, as chat bubbles. */
export const HowItWorksCard: React.FC = () => (
  <Card icon={CircleHelp} title="كيف يعمل؟" description="ثلاث خطوات، ومع كل خطوة الرسالة التي تظهر للعميل.">
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
      {[
        { title: 'يضغط العميل «أكّد طلبك» بعد الطلب', chat: [{ from: 'customer' as const, text: 'أريد تأكيد الطلب OR-1001' }] },
        { title: 'يصل الرد فورًا ويتأكد الطلب', chat: [{ from: 'store' as const, text: 'تم تأكيد طلبك OR-1001، وسنتواصل معك عند تجهيزه.' }] },
        {
          title: 'عندما يصبح «قيد التجهيز» يُسأل العميل مرة أخرى',
          chat: [
            { from: 'store' as const, text: 'طلبك جاهز. أرسل 1 لنشحنه أو 2 لنلغيه.' },
            { from: 'customer' as const, text: '1' },
          ],
        },
      ].map((s, i) => (
        <div key={s.title} className="rounded-container border border-[var(--c-line)] bg-[var(--c-surface-2)] p-3 space-y-3">
          <div className="flex items-center gap-2 pb-1.5 border-b border-[var(--c-brand)]/30">
            <span className="w-6 h-6 rounded-badge bg-[var(--c-brand)] text-[var(--c-on-brand)] text-xs font-bold flex items-center justify-center">{i + 1}</span>
            <span className="text-xs font-bold text-[var(--c-text)]">{s.title}</span>
          </div>
          <div className="space-y-2 rounded-container bg-[var(--c-wa-bg)] p-2.5">
            {s.chat.map((m, k) => (
              <Bubble key={k} from={m.from} text={m.text} />
            ))}
          </div>
        </div>
      ))}
    </div>
    <Bullets items={['إذا لم يرد العميل يبقى الطلب «بانتظار التأكيد»، ويمكنك مراسلته من صفحة الطلب.', 'كل رسالة تُسجَّل، ولا تُرسل أي رسالة لعميل لم يطلب من متجرك.']} />
  </Card>
);

/** What the system protects and what it cannot control. */
export const LimitsCard: React.FC = () => (
  <Card icon={TriangleAlert} title="حدود الحل الحالي" description="ما يحميه النظام، وما لا يمكن التحكم فيه." bodyClassName="p-4 sm:p-5 space-y-3">
    <Bullets
      items={[
        'يُربط رقمك بمسح كود مثل واتساب ويب. هذا ليس الحل الرسمي من واتساب، لذلك تُرسل الرسائل بهدوء وبحد يومي مناسب لعمر الرقم.',
        'نصيحة: خصّص رقمًا لإشعارات الطلبات الآلية بعيدًا عن رقم المبيعات، حتى لا تزدحم محادثاتك مع العملاء برسائل التأكيد. وإذا لم يكن لديك إلا رقمك الأساسي فاربطه عادي.',
        'إذا كان حجم طلباتك كبيرًا (مئات في اليوم)، فالأنسب الانتقال إلى واجهة واتساب الرسمية (Cloud API): يُسجّل الرقم لدى ميتا وتُرسل الرسائل بقوالب معتمدة. هذا الربط متاح في المنصة من طريقة الربط المعتمد من Meta.',
      ]}
    />
  </Card>
);
