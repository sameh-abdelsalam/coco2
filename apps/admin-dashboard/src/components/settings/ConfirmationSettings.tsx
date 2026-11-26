import React, { useCallback, useEffect, useState } from 'react';
import { CONFIRMATION_NEEDS_MERCHANT } from '@/lib/order-flow/confirmation';
import { AlertTriangle, CheckCircle2, Info, Lightbulb, ShieldCheck, Unlink, XCircle } from 'lucide-react';
import { SiWhatsapp } from 'react-icons/si';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { MoneyInput } from '@/components/shipping/ShippingPolicies';
import { useCollection } from '@/lib/collection';
import { ordersStore } from '@/lib/orders-store';
import { ConfirmDialog } from '@/components/data-table';
import { refreshWhatsApp, unlinkWhatsApp, useWhatsApp, whatsappReady } from '@/lib/api/whatsapp-api';
import { reportFailure } from '@/lib/api/records';
import { notify } from '@/lib/notify';
import { WhatsAppQrDialog } from './whatsapp/WhatsAppQrDialog';
import type { StoreSettings } from '@/lib/settings-store';
import { FieldError, inputCls, type FieldErrors } from '@/components/common/form';
import { SettingsCard } from './SettingsCard';

type Confirmation = StoreSettings['confirmation'];

const Box: React.FC<{ title: string; hint?: string; tone?: 'plain' | 'warn' | 'info'; icon?: React.ReactNode; children?: React.ReactNode; aside?: React.ReactNode }> = ({ title, hint, tone = 'plain', icon, children, aside }) => (
  <div
    className={cn(
      'rounded-container border p-3 space-y-2',
      tone === 'warn' ? 'bg-amber-50 border-amber-300' : tone === 'info' ? 'bg-sky-50/60 border-sky-200' : 'bg-[#F7F9FB] border-[#E1E7EE]',
    )}
  >
    <div className="flex items-start justify-between gap-3">
      <div className="flex items-start gap-2">
        {icon}
        <div>
          <span className="block text-sm font-bold text-[#17212F]">{title}</span>
          {hint && <span className="block text-xs text-[#526174] mt-0.5 leading-relaxed">{hint}</span>}
        </div>
      </div>
      {aside}
    </div>
    {children}
  </div>
);

const Bullets: React.FC<{ items: string[]; ordered?: boolean }> = ({ items, ordered }) => {
  const Tag = ordered ? 'ol' : 'ul';
  return (
    <Tag className={cn('space-y-1.5 text-xs text-[#17212F] leading-relaxed pr-5', ordered ? 'list-decimal' : 'list-disc')}>
      {items.map((i) => (
        <li key={i}>{i}</li>
      ))}
    </Tag>
  );
};

/** A chat bubble that shows the message the customer sees. */
const Bubble: React.FC<{ from: 'customer' | 'store'; text: string }> = ({ from, text }) => (
  <div className={cn('flex', from === 'store' ? 'justify-start' : 'justify-end')}>
    <span
      className={cn(
        'max-w-[85%] px-3 py-2 text-xs leading-relaxed shadow-xs',
        from === 'store' ? 'bg-white border border-[#E1E7EE] rounded-container rounded-tr-badge' : 'bg-[#DCF8C6] text-[#17212F] rounded-container rounded-tl-badge',
      )}
    >
      {text}
    </span>
  </div>
);

const waLink = (phone: string, text: string) => {
  const d = phone.replace(/\D/g, '');
  const intl = d.startsWith('0') && d.length === 11 ? '2' + d : d;
  return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
};

/** Order confirmation over WhatsApp: link the number, sending rules, how it works, and limits. */
export const ConfirmationSettings: React.FC<{ c: Confirmation; set: (p: Partial<Confirmation>) => void; storeName: string; errors: FieldErrors }> = ({ c, set, storeName, errors }) => {
  const [orders] = useCollection(ordersStore);
  const [qrOpen, setQrOpen] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const wa = useWhatsApp();
  const connected = whatsappReady(wa);
  const closeQr = useCallback(() => setQrOpen(false), []);

  // The number's status is read when the page opens and again after the QR window closes.
  useEffect(() => {
    if (!qrOpen) void refreshWhatsApp();
  }, [qrOpen]);

  // Orders waiting for a manual confirmation
  const waiting = orders.filter((o) => o.deliveryStatus === 'new' && CONFIRMATION_NEEDS_MERCHANT.includes(o.confirmation?.state ?? 'manual'));

  return (
    <div className="space-y-3">
      {/* Step 1: link the number */}
      <SettingsCard n={1} title="ربط رقم واتساب" hint="تُرسل الرسائل من رقمك أنت، ويرى العميل اسمك ورقمك.">
        <div className="space-y-2">
          <span className="block text-sm font-bold text-[#17212F]">هل هذا الرقم قديم أم جديد؟</span>
          <span className="block text-xs text-[#526174] leading-relaxed">
            نسأل لنعرف حد الاستخدام المناسب لرقمك على واتساب: الرقم القديم الذي عليه محادثات حقيقية يُسمح له بعدد رسائل أكبر، والرقم الجديد نبدأ معه بعدد أقل ونزيده تدريجيًا، ليبقى رقمك يعمل بثبات.
          </span>
          <div role="radiogroup" aria-label="عمر الرقم" className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(
              [
                ['old', 'قديم', 'يعمل على واتساب منذ شهور وعليه محادثات حقيقية.'],
                ['new', 'جديد', 'شريحة أو رقم جديد، أو ليس عليه محادثات كثيرة.'],
              ] as const
            ).map(([id, label, hint]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={c.numberAge === id}
                onClick={() => set({ numberAge: id })}
                className={cn('motion-micro text-right p-3 rounded-container border cursor-pointer', c.numberAge === id ? 'bg-[#E5F5EB] border-[#00A844]' : 'bg-white border-[#C5CED9] hover:bg-[#F7F9FB]')}
              >
                <span className={cn('block text-sm font-bold', c.numberAge === id ? 'text-[#007E33]' : 'text-[#17212F]')}>{label}</span>
                <span className="block text-xs text-[#526174] mt-1">{hint}</span>
              </button>
            ))}
          </div>
        </div>

        <Box tone="info" icon={<Lightbulb className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />} title="نصيحة" hint="يُفضّل تخصيص رقم لإشعارات الطلبات الآلية بعيدًا عن رقم المبيعات، حتى لا تزدحم محادثاتك مع العملاء برسائل التأكيد." />

        <button
          type="button"
          onClick={() => setQrOpen(true)}
          disabled={!c.numberAge}
          className="motion-micro motion-press inline-flex items-center gap-2 px-5 py-2.5 rounded-control bg-[#00A844] text-white text-sm font-bold hover:bg-[#008F3A] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <SiWhatsapp className="w-4 h-4" />
          {wa.linked ? 'اربط رقمًا آخر' : 'اربط الرقم'}
        </button>
        {!c.numberAge && <p className="text-[11px] text-[#68778A] -mt-2">اختر هل الرقم قديم أم جديد أولًا.</p>}

        <Box
          title="صحة الرقم"
          hint="نراقب رقمك ونوقف الإرسال إذا حدث أي خلل."
          icon={<ShieldCheck className="w-4 h-4 text-[#00A844] shrink-0 mt-0.5" />}
          aside={
            <span className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-badge text-[11px] font-bold', connected ? 'bg-[#E5F5EB] text-[#007E33]' : 'bg-[#F1F4F7] text-[#526174]')}>
              {connected ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
              {connected ? 'مربوط' : wa.linked ? 'مربوط وغير متصل' : 'غير مربوط'}
            </span>
          }
        >
          {!wa.linked && <p className="text-xs text-[#526174]">اربط الرقم أولًا ليعمل التأكيد.</p>}
          {wa.linked && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#526174]">
                الرقم: <span dir="ltr" data-no-tatweel className="font-bold text-[#17212F]">{wa.phone ? `+${wa.phone}` : '-'}</span>
                {' '}· رسائل في الانتظار: <span className="font-bold text-[#17212F]">{wa.queued}</span>
                {!wa.connected && <span className="block text-amber-600 mt-1">الهاتف غير متصل الآن. تأكد أن الهاتف يعمل وعليه إنترنت.</span>}
              </span>
              <button type="button" onClick={() => setConfirmUnlink(true)} className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-white border border-rose-200 text-rose-600 font-bold cursor-pointer">
                <Unlink className="w-3.5 h-3.5" />
                فصل الرقم
              </button>
            </div>
          )}
        </Box>

        <Box title="إذا توقف الإرسال" icon={<AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />}>
          <Bullets
            ordered
            items={[
              'أوقف أي رسائل جماعية أو إعلانية من هذا الرقم، ولا ترسل منه شيئًا لمدة 24 ساعة.',
              'أكّد طلبات العملاء يدويًا من القائمة التالية (لكل طلب زر يفتح واتساب برسالة جاهزة).',
              'اربط رقمًا آخر بمسح كود جديد من الخطوة 1، وأجب عن سؤال هل الرقم قديم أم جديد.',
              'الرقم الجديد يبدأ تدريجيًا: 20 رسالة في اليوم، ثم يزيد تلقائيًا على مدى أسبوع.',
            ]}
          />
        </Box>

        <Box title="طلبات تنتظر تأكيدًا يدويًا" hint={waiting.length ? `${waiting.length} طلب` : undefined}>
          {waiting.length === 0 ? (
            <p className="text-xs text-[#68778A]">لا توجد طلبات تنتظر التأكيد.</p>
          ) : (
            <div className="rounded-container border border-[#E1E7EE] bg-white divide-y divide-[#E1E7EE]">
              {waiting.map((o) => (
                <div key={o.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                  <span className="font-bold font-mono text-[#17212F]">{o.orderNumber}</span>
                  <span className="text-[#17212F]">{o.customerName}</span>
                  <span className="text-[#526174]">{o.total.toLocaleString('en-US')} ج.م</span>
                  <a
                    href={waLink(o.customerPhone, `مرحبًا ${o.customerName}، شكرًا لطلبك من ${storeName}. طلبك رقم ${o.orderNumber} بقيمة ${o.total} ج.م. هل تؤكد الطلب؟`)}
                    target="_blank"
                    rel="noreferrer"
                    className="motion-micro inline-flex items-center gap-1.5 px-2.5 py-1 rounded-control border border-[#00A844]/30 bg-[#E5F5EB] text-[#007E33] font-bold hover:bg-[#D6F0DE]"
                  >
                    <SiWhatsapp className="w-3.5 h-3.5 text-[#25D366]" />
                    تأكيد عبر واتساب
                  </a>
                </div>
              ))}
            </div>
          )}
        </Box>
      </SettingsCard>

      {/* Step 2: confirmation messages */}
      <SettingsCard n={2} title="رسائل التأكيد" hint={connected ? 'شغّل التأكيد وحدد طريقة الإرسال.' : 'اربط الرقم أولًا لتستطيع تشغيل التأكيد.'}>
        <Switch
          checked={c.whatsappEnabled}
          onChange={(v) => set({ whatsappEnabled: v })}
          disabled={!connected}
          label="تأكيد الطلبات عبر واتساب"
          description="يصل للعميل الذي يطلب من المتجر رسالة، وبرد واحد (1) يتأكد الطلب."
          className="p-3 rounded-container bg-[#F7F9FB] border border-[#E1E7EE]"
        />
        <Switch
          checked={c.autoSend}
          onChange={(v) => set({ autoSend: v })}
          disabled={!connected}
          label="إرسال الرسالة تلقائيًا مع كل طلب جديد"
          description="إذا أوقفته فسترسل أنت من صفحة الطلب. تُرسل الرسائل واحدة تلو الأخرى بفاصل بسيط، ولا تُرسل أي رسالة لعميل لم يوافق عليها."
          className="p-3 rounded-container bg-[#F7F9FB] border border-[#E1E7EE]"
        />
        <Box title="حد الاستخدام لرقمك" icon={<Info className="w-4 h-4 text-[#00A844] shrink-0 mt-0.5" />}>
          {c.numberAge === 'new' ? (
            <Bullets
              items={[
                'رقمك جديد، فنبدأ معه بفترة تسخين: 20 رسالة في اليوم، ثم يزيد العدد تلقائيًا على مدى أسبوع.',
                'العميل الذي يضغط زر صفحة الشكر ويراسلك أولًا نرد عليه فورًا، ولا يُحتسب ذلك من الحد.',
                'الرسائل التي تزيد على الحد تنتظر وتُرسل لاحقًا، ويظهر الطلب باللون الأحمر عندك إذا تأخر أكثر من 15 دقيقة.',
              ]}
            />
          ) : c.numberAge === 'old' ? (
            <Bullets
              items={[
                'رقمك قديم وعليه محادثات حقيقية، فنسمح لك بعدد رسائل أكبر دون فترة تسخين.',
                'حتى 30 رسالة في الساعة، وحتى 200 رسالة في اليوم.',
                'العميل الذي يضغط زر صفحة الشكر ويراسلك أولًا نرد عليه فورًا، ولا يُحتسب ذلك من الحد.',
                'الرسائل التي تزيد على الحد تنتظر وتُرسل لاحقًا، ويظهر الطلب باللون الأحمر عندك إذا تأخر أكثر من 15 دقيقة.',
              ]}
            />
          ) : (
            <p className="text-xs text-[#526174]">اختر في الخطوة 1 هل الرقم قديم أم جديد لتعرف حد الاستخدام.</p>
          )}
        </Box>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-[#526174]">نص رسالة التأكيد (اختياري)</span>
          <textarea
            value={c.message}
            onChange={(e) => set({ message: e.target.value })}
            rows={3}
            placeholder={`مرحبًا {name}، شكرًا لطلبك من ${storeName}. طلبك رقم {order} بقيمة {total}. أرسل 1 لتأكيده.`}
            className={cn(inputCls, 'h-auto py-2 resize-y leading-relaxed')}
          />
          <span className="text-[11px] text-[#68778A]">
            اتركه فارغًا لاستخدام النص الجاهز. يمكنك استخدام: <span dir="ltr" className="font-mono">{'{name} {store} {order} {total}'}</span>
          </span>
        </label>
      </SettingsCard>

      {/* Step 3: how it works */}
      <SettingsCard n={3} title="كيف يعمل؟" hint="ثلاث خطوات، ومع كل خطوة الرسالة التي تظهر للعميل.">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {[
            { title: 'يضغط العميل «أكّد طلبك» بعد الطلب', chat: [{ from: 'customer' as const, text: 'أريد تأكيد الطلب #1001' }] },
            { title: 'نرد فورًا ويتأكد الطلب', chat: [{ from: 'store' as const, text: 'تم تأكيد طلبك #1001، وسنتواصل معك عند تجهيزه.' }] },
            {
              title: 'عندما يصبح «قيد التجهيز» نسأله مرة أخرى',
              chat: [
                { from: 'store' as const, text: 'طلبك جاهز. أرسل 1 لنشحنه أو 2 لنلغيه.' },
                { from: 'customer' as const, text: '1' },
              ],
            },
          ].map((s, i) => (
            <div key={s.title} className="rounded-container border border-[#E1E7EE] bg-[#F7F9FB] p-3 space-y-3">
              <div className="flex items-center gap-2 pb-1.5 border-b border-[#00A844]/30">
                <span className="w-6 h-6 rounded-full bg-[#00A844] text-white text-xs font-bold flex items-center justify-center">{i + 1}</span>
                <span className="text-xs font-bold text-[#17212F]">{s.title}</span>
              </div>
              <div className="space-y-2 rounded-container bg-[#ECE5DD] p-2.5">
                {s.chat.map((m, k) => (
                  <Bubble key={k} from={m.from} text={m.text} />
                ))}
              </div>
            </div>
          ))}
        </div>
        <Bullets
          items={[
            'إذا لم يرد العميل يبقى الطلب «بانتظار التأكيد»، ويمكنك مراسلته من صفحة الطلب. وإذا كتب «إيقاف» فلن نرسل له مرة أخرى.',
            'كل رسالة تُسجَّل، ولا تُرسل أي رسالة لعميل لم يطلب من متجرك.',
          ]}
        />
      </SettingsCard>

      {/* Confirmation rules */}
      <SettingsCard title="قواعد التأكيد" hint="تحدد ما يحدث للطلب إذا لم يرد العميل.">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-3xl">
          {(
            [
              ['replyHours', 'مهلة الرد', 'بعدها يظهر الطلب في تبويب «يحتاج إلى إجراء».'],
              ['autoCancelHours', 'إلغاء الطلب غير المؤكد تلقائيًا بعد', 'اكتب 0 لعدم الإلغاء التلقائي.'],
            ] as const
          ).map(([k, label, hint]) => (
            <label key={k} className="flex flex-col gap-1.5">
              <span className="text-xs font-bold text-[#526174]">{label}</span>
              <div className="relative">
                <input value={String(c[k])} onChange={(e) => set({ [k]: Number(e.target.value.replace(/\D/g, '')) || 0 })} inputMode="numeric" className={cn(inputCls, 'pl-14')} />
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#526174]">ساعة</span>
              </div>
              <span className="text-[11px] text-[#68778A]">{hint}</span>
            </label>
          ))}
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-[#526174]">اتصال هاتفي للطلبات من (اختياري)</span>
            <MoneyInput value={c.callAbove} onChange={(v) => set({ callAbove: v })} label="اتصال هاتفي للطلبات من" />
            <span className="text-[11px] text-[#68778A]">تحتاج الطلبات بهذه القيمة فأكثر إلى تأكيد بالهاتف أيضًا.</span>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-[#526174]">تأكيد تلقائي للعملاء الموثوقين (اختياري)</span>
            <div className="relative">
              <input
                value={c.trustedRate === undefined ? '' : String(c.trustedRate)}
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, '');
                  set({ trustedRate: v === '' ? undefined : Math.min(Number(v), 100) });
                }}
                inputMode="numeric"
                placeholder="90"
                className={cn(inputCls, 'pl-10')}
              />
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#526174]">%</span>
            </div>
            <span className="text-[11px] text-[#68778A]">يُؤكَّد الطلب دون رسالة إذا كانت نسبة استلام العميل بهذه القيمة فأكثر.</span>
          </label>
        </div>
      </SettingsCard>

      {/* Wallet transfer reminder */}
      <SettingsCard title="تذكير العميل بالتحويل" hint="للطلبات التي تنتظر تحويلًا على المحفظة ولم يصل بعد.">
        <Switch
          checked={connected && c.transferReminderAuto}
          disabled={!connected}
          onChange={(v) => set({ transferReminderAuto: v })}
          label="إرسال التذكير تلقائيًا عبر واتساب"
          description={connected ? (c.transferReminderAuto ? 'يُرسل مرة واحدة لكل طلب.' : 'يرسله الموظف بنفسه من صفحة الطلب.') : 'اربط رقم واتساب أولًا لتشغيل التذكير التلقائي.'}
        />
        <label className="flex flex-col gap-1.5 max-w-xs">
          <span className="text-xs font-bold text-[#526174]">يُرسل التذكير بعد</span>
          <div className="relative">
            <input value={String(c.transferReminderMinutes)} onChange={(e) => set({ transferReminderMinutes: Number(e.target.value.replace(/D/g, '')) || 0 })} inputMode="numeric" className={cn(inputCls, 'pl-14')} />
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#526174]">دقيقة</span>
          </div>
          <span className="text-[11px] text-[#68778A]">من وقت الطلب، ويكون أقل من مهلة التحويل في «الطلبات والدفع».</span>
          <FieldError message={errors.transferReminderMinutes} />
        </label>
      </SettingsCard>

      {/* Limits of the current solution */}
      <SettingsCard title="حدود الحل الحالي" hint="ما يحميه النظام، وما لا يمكن التحكم فيه." className="space-y-3">
        <Bullets
          items={[
            'يُربط رقمك بمسح كود مثل واتساب ويب. هذا ليس الحل الرسمي من واتساب، لذلك تُرسل الرسائل بهدوء وبحدود نضبطها لك.',
            'نصيحة: خصّص رقمًا لإشعارات الطلبات الآلية بعيدًا عن رقم المبيعات، حتى لا تزدحم محادثاتك مع العملاء برسائل التأكيد. وإذا لم يكن لديك إلا رقمك الأساسي فاربطه عادي.',
            'إذا كان حجم طلباتك كبيرًا (مئات في اليوم)، فالأنسب الانتقال إلى واجهة واتساب الرسمية (Cloud API): يُسجّل الرقم لدى ميتا وتُرسل الرسائل بقوالب معتمدة. نجهّز الربط لها، ونفعّلها معك عندما تحتاجها.',
          ]}
        />
      </SettingsCard>

      <WhatsAppQrDialog open={qrOpen} onClose={closeQr}>
        <Bullets ordered items={['افتح واتساب على الهاتف الذي عليه الرقم.', 'اضغط «الأجهزة المرتبطة» ثم «ربط جهاز».', 'وجّه الكاميرا إلى الكود.']} />
      </WhatsAppQrDialog>
      <ConfirmDialog
        open={confirmUnlink}
        destructive
        title="فصل رقم واتساب"
        description={<>تتوقف رسائل التأكيد والتذكير من هذا الرقم حتى تربط رقمًا من جديد.</>}
        confirmLabel="فصل الرقم"
        doneMessage={false}
        onConfirm={() => {
          setConfirmUnlink(false);
          void unlinkWhatsApp().then((error) => (error ? reportFailure(error) : notify.success('تم فصل رقم واتساب')));
        }}
        onCancel={() => setConfirmUnlink(false)}
      />
    </div>
  );
};
