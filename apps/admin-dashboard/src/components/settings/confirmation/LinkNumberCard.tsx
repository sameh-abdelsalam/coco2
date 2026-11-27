import React from 'react';
import { AlertTriangle, CheckCircle2, Lightbulb, ShieldCheck, Unlink, XCircle } from 'lucide-react';
import { SiWhatsapp } from 'react-icons/si';
import { cn } from 'cn';
import { whatsappLink } from '@/lib/phone';
import type { useWhatsApp } from '@/lib/api/whatsapp-api';
import type { StoreSettings } from '@/lib/settings-store';
import type { FullOrder } from '@/types';
import { SettingsCard } from '../SettingsCard';
import { Box, Bullets } from './confirmation-parts';

type Confirmation = StoreSettings['confirmation'];

type Props = {
  c: Confirmation;
  set: (p: Partial<Confirmation>) => void;
  storeName: string;
  wa: ReturnType<typeof useWhatsApp>;
  connected: boolean;
  /** Orders waiting for a manual confirmation. */
  waiting: FullOrder[];
  onOpenQr: () => void;
  onUnlink: () => void;
};

/** Step 1: number age, linking by QR, the number's health, what to do if sending stops, and orders to confirm by hand. */
export const LinkNumberCard: React.FC<Props> = ({ c, set, storeName, wa, connected, waiting, onOpenQr, onUnlink }) => (
<SettingsCard n={1} title="ربط رقم واتساب" hint="تُرسل الرسائل من رقمك أنت، ويرى العميل اسمك ورقمك.">
  <div className="space-y-2">
    <span className="block text-sm font-bold text-[#1E2022]">هل هذا الرقم قديم أم جديد؟</span>
    <span className="block text-xs text-[#64748B] leading-relaxed">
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
          className={cn('motion-micro text-right p-3 rounded-container border cursor-pointer', c.numberAge === id ? 'bg-[#FFF0F0] border-[#E60000]' : 'bg-white border-[#E2E5EB] hover:bg-[#F8FAFC]')}
        >
          <span className={cn('block text-sm font-bold', c.numberAge === id ? 'text-[#BD0000]' : 'text-[#1E2022]')}>{label}</span>
          <span className="block text-xs text-[#64748B] mt-1">{hint}</span>
        </button>
      ))}
    </div>
  </div>

  <Box tone="info" icon={<Lightbulb className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />} title="نصيحة" hint="يُفضّل تخصيص رقم لإشعارات الطلبات الآلية بعيدًا عن رقم المبيعات، حتى لا تزدحم محادثاتك مع العملاء برسائل التأكيد." />

  <button
    type="button"
    onClick={onOpenQr}
    disabled={!c.numberAge}
    className="motion-micro motion-press inline-flex items-center gap-2 px-5 py-2.5 rounded-control bg-[#E60000] text-white text-sm font-bold hover:bg-[#BD0000] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
  >
    <SiWhatsapp className="w-4 h-4" />
    {wa.linked ? 'اربط رقمًا آخر' : 'اربط الرقم'}
  </button>
  {!c.numberAge && <p className="text-[11px] text-[#94A3B8] -mt-2">اختر هل الرقم قديم أم جديد أولًا.</p>}

  <Box
    title="صحة الرقم"
    hint="نراقب رقمك ونوقف الإرسال إذا حدث أي خلل."
    icon={<ShieldCheck className="w-4 h-4 text-[#E60000] shrink-0 mt-0.5" />}
    aside={
      <span className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-badge text-[11px] font-bold', connected ? 'bg-[#FFF0F0] text-[#BD0000]' : 'bg-[#F1F5F9] text-[#64748B]')}>
        {connected ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
        {connected ? 'مربوط' : wa.linked ? 'مربوط وغير متصل' : 'غير مربوط'}
      </span>
    }
  >
    {!wa.linked && <p className="text-xs text-[#64748B]">اربط الرقم أولًا ليعمل التأكيد.</p>}
    {wa.linked && (
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-[#64748B]">
          الرقم: <span dir="ltr" className="font-bold text-[#1E2022]">{wa.phone ? `+${wa.phone}` : '-'}</span>
          {' '}· رسائل في الانتظار: <span className="font-bold text-[#1E2022]">{wa.queued}</span>
          {!wa.connected && <span className="block text-amber-600 mt-1">الهاتف غير متصل الآن. تأكد أن الهاتف يعمل وعليه إنترنت.</span>}
        </span>
        <button type="button" onClick={onUnlink} className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-white border border-rose-200 text-rose-600 font-bold cursor-pointer">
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
      <p className="text-xs text-[#94A3B8]">لا توجد طلبات تنتظر التأكيد.</p>
    ) : (
      <div className="rounded-container border border-[#E2E5EB] bg-white divide-y divide-[#E2E5EB]">
        {waiting.map((o) => (
          <div key={o.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
            <span className="font-bold font-mono text-[#1E2022]">{o.orderNumber}</span>
            <span className="text-[#1E2022]">{o.customerName}</span>
            <span className="text-[#64748B]">{o.total.toLocaleString('en-US')} ج.م</span>
            <a
              href={whatsappLink(o.customerPhone, `مرحبًا ${o.customerName}، شكرًا لطلبك من ${storeName}. طلبك رقم ${o.orderNumber} بقيمة ${o.total} ج.م. هل تؤكد الطلب؟`)}
              target="_blank"
              rel="noreferrer"
              className="motion-micro inline-flex items-center gap-1.5 px-2.5 py-1 rounded-control border border-[#E60000]/30 bg-[#FFF0F0] text-[#BD0000] font-bold hover:bg-[#FFE0E0]"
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
);
