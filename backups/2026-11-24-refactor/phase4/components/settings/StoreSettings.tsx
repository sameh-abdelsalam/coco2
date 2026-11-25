import React, { useRef, useState } from 'react';
import { Check, ChevronDown, Copy, ExternalLink, Globe, ImagePlus, Info, Megaphone, Phone, ScrollText, Store, X, type LucideIcon } from 'lucide-react';
import { SiFacebook, SiInstagram, SiTiktok, SiWhatsapp } from 'react-icons/si';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import type { StoreSettings as Settings } from '@/lib/settings-store';

type StoreData = Settings['store'];

const inputCls =
  'motion-micro h-10 w-full px-3 rounded-control border border-[#C5CED9] bg-white text-sm text-[#17212F] placeholder:text-[#68778A] focus:outline-none focus:border-[#00A844] focus:ring-1 focus:ring-[#00A844]';
const textareaCls = cn(inputCls, 'h-auto py-2 resize-y leading-relaxed');
const ltr = cn(inputCls, 'text-right');

const Field: React.FC<{ label: string; hint?: string; children: React.ReactNode; className?: string }> = ({ label, hint, children, className }) => (
  <label className={cn('flex flex-col gap-1.5', className)}>
    <span className="text-xs font-bold text-[#526174]">{label}</span>
    {children}
    {hint && <span className="text-[11px] text-[#68778A]">{hint}</span>}
  </label>
);

/** A settings section that opens like an accordion; the status on the right summarizes it. */
const Section: React.FC<{ id: string; open: string | null; setOpen: (id: string | null) => void; icon: LucideIcon; title: string; hint: string; status?: React.ReactNode; children: React.ReactNode }> = ({
  id,
  open,
  setOpen,
  icon: Icon,
  title,
  hint,
  status,
  children,
}) => {
  const isOpen = open === id;
  return (
    <section className={cn('motion-enter bg-white rounded-surface border shadow-xs overflow-hidden', isOpen ? 'border-[#00A844]/40' : 'border-[#C5CED9]')}>
      <button type="button" onClick={() => setOpen(isOpen ? null : id)} aria-expanded={isOpen} className="w-full flex items-center gap-3 p-4 text-right cursor-pointer hover:bg-[#F7F9FB]">
        <span className={cn('w-9 h-9 rounded-icon flex items-center justify-center shrink-0', isOpen ? 'bg-[#00A844] text-white' : 'bg-[#E5F5EB] text-[#00A844]')}>
          <Icon className="w-4 h-4" />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-bold text-[#17212F]">{title}</span>
          <span className="block text-xs text-[#526174] mt-0.5">{hint}</span>
        </span>
        {status}
        <ChevronDown className={cn('w-4 h-4 text-[#526174] shrink-0 transition-transform duration-200', isOpen && 'rotate-180 text-[#00A844]')} />
      </button>
      {isOpen && <div className="motion-enter px-4 pb-4 pt-3 space-y-4 border-t border-[#00A844]/30">{children}</div>}
    </section>
  );
};

const Status: React.FC<{ ok: boolean; okText: string; badText: string }> = ({ ok, okText, badText }) => (
  <span className={cn('shrink-0 px-2 py-0.5 rounded-badge text-[11px] font-bold', ok ? 'bg-[#E5F5EB] text-[#007E33]' : 'bg-[#F1F4F7] text-[#526174]')}>{ok ? okText : badText}</span>
);

/** Store settings tab: storefront on/off and its fixed link, then collapsible sections. */
export const StoreSettings: React.FC<{ s: StoreData; set: (p: Partial<StoreData>) => void }> = ({ s, set }) => {
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const logoRef = useRef<HTMLInputElement>(null);
  const url = `https://${s.link}`;
  const socialCount = [s.phone, s.whatsapp, s.email, s.social.facebook, s.social.instagram, s.social.tiktok].filter((x) => x.trim()).length;

  return (
    <div className="space-y-3">
      {/* Storefront on/off and link */}
      <section className="motion-enter bg-white rounded-surface border border-[#C5CED9] shadow-xs p-4 sm:p-5 space-y-4">
        <header className="flex items-start justify-between gap-3 pb-2 border-b border-[#00A844]/30">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#17212F]">تشغيل المتجر</h2>
            <p className="text-xs text-[#526174] mt-0.5">عندما يكون المتجر يعمل، يستطيع العملاء التصفح والطلب من الرابط.</p>
          </div>
          <span className={cn('shrink-0 px-2 py-0.5 rounded-badge text-[11px] font-bold', s.active ? 'bg-[#E5F5EB] text-[#007E33]' : 'bg-rose-50 text-rose-700')}>{s.active ? 'يعمل' : 'متوقف'}</span>
        </header>

        <div className="space-y-2">
          <span className="block text-xs font-bold text-[#526174]">رابط متجرك</span>
          <div className="flex flex-wrap gap-2">
            <input readOnly value={url} dir="ltr" aria-label="رابط متجرك" onFocus={(e) => e.target.select()} className={cn(ltr, 'flex-1 min-w-[14rem] bg-[#F7F9FB] font-mono')} />
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 rounded-control border border-[#C5CED9] bg-white text-xs font-bold text-[#17212F] hover:bg-[#F1F4F7] h-10"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              افتح المتجر
            </a>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(url);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 rounded-control border border-[#C5CED9] bg-white text-xs font-bold text-[#17212F] hover:bg-[#F1F4F7] h-10 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#00A844]" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'تم النسخ' : 'انسخ'}
            </button>
          </div>
          <p className="flex items-center gap-1.5 text-[11px] text-[#68778A]">
            <Info className="w-3.5 h-3.5" />
            يُكتب عنوان المتجر مرة واحدة عند التسجيل ولا يتغيّر.
          </p>
        </div>

        <Switch
          checked={s.active}
          onChange={(v) => set({ active: v })}
          label="المتجر الإلكتروني يعمل"
          description="إذا أوقفته فسيُظهر الرابط أن المتجر غير موجود، وتتوقف الطلبات الجديدة. الطلبات السابقة لا تتأثر."
          className={cn('p-3 rounded-container border', s.active ? 'bg-[#F7F9FB] border-[#E1E7EE]' : 'bg-rose-50 border-rose-200')}
        />
      </section>

      <Section id="info" open={open} setOpen={setOpen} icon={Store} title="بيانات المتجر" hint="الاسم والنبذة وشريط الإعلان التي تظهر لعملائك.">
        <Field label="اسم المتجر">
          <input value={s.name} onChange={(e) => set({ name: e.target.value })} className={inputCls} />
        </Field>
        <Field label="نبذة عن المتجر (اختياري)" hint="سطر أو سطران يعرّفان عملاءك بمتجرك.">
          <textarea value={s.bio} onChange={(e) => set({ bio: e.target.value })} rows={2} className={textareaCls} />
        </Field>
        <Switch
          checked={s.announcementEnabled}
          onChange={(v) => set({ announcementEnabled: v })}
          label="شريط الإعلان"
          description="شريط صغير أعلى المتجر لعرض عرض أو معلومة مهمة."
          className="p-3 rounded-container bg-[#F7F9FB] border border-[#E1E7EE]"
        />
        {s.announcementEnabled && (
          <Field label="نص شريط الإعلان" className="motion-enter">
            <div className="relative">
              <Megaphone className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#00A844]" />
              <input value={s.announcement} onChange={(e) => set({ announcement: e.target.value })} placeholder="شحن مجاني للطلبات فوق 1000 ج.م" className={cn(inputCls, 'pr-9')} />
            </div>
          </Field>
        )}
      </Section>

      <Section
        id="policies"
        open={open}
        setOpen={setOpen}
        icon={ScrollText}
        title="سياسات الشحن والاستبدال"
        hint="تظهر في صفحة كل منتج، إلا المنتج الذي كتبت له سياسة خاصة."
        status={<Status ok={!!(s.shippingPolicy.trim() && s.returnPolicy.trim())} okText="مكتوبة" badText="غير مكتوبة" />}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Field label="سياسة الشحن">
            <textarea value={s.shippingPolicy} onChange={(e) => set({ shippingPolicy: e.target.value })} rows={4} placeholder="يصل الطلب خلال 2 إلى 4 أيام عمل..." className={textareaCls} />
          </Field>
          <Field label="سياسة الاستبدال والاسترجاع">
            <textarea value={s.returnPolicy} onChange={(e) => set({ returnPolicy: e.target.value })} rows={4} placeholder="يمكن الاستبدال خلال 14 يومًا من الاستلام..." className={textareaCls} />
          </Field>
        </div>
      </Section>

      <Section id="logo" open={open} setOpen={setOpen} icon={ImagePlus} title="الشعار" hint="يظهر أعلى المتجر وفي تبويب المتصفح." status={<Status ok={!!s.logo} okText="موجود" badText="غير موجود" />}>
        <div className="flex items-center gap-3">
          {s.logo ? (
            <div className="relative w-24 h-24">
              <img src={s.logo} alt="شعار المتجر" className="w-full h-full object-contain rounded-container border border-[#C5CED9] bg-white p-1" />
              <button type="button" onClick={() => set({ logo: undefined })} aria-label="حذف الشعار" className="absolute -top-1.5 -left-1.5 w-6 h-6 rounded-full bg-white border border-[#C5CED9] text-rose-600 flex items-center justify-center cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => logoRef.current?.click()} className="motion-micro w-24 h-24 rounded-container border border-dashed border-[#00A844] bg-[#E5F5EB]/40 hover:bg-[#E5F5EB] text-[#007E33] flex flex-col items-center justify-center gap-1 text-xs font-bold cursor-pointer">
              <ImagePlus className="w-5 h-5" />
              أضف الشعار
            </button>
          )}
          <span className="text-[11px] text-[#68778A]">يُفضّل PNG أو SVG بخلفية شفافة، ومربع الشكل ليظهر جيدًا في تبويب المتصفح.</span>
          <input
            ref={logoRef}
            type="file"
            accept="image/png,image/svg+xml,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) set({ logo: URL.createObjectURL(f) });
            }}
          />
        </div>
      </Section>

      <Section
        id="contact"
        open={open}
        setOpen={setOpen}
        icon={Phone}
        title="التواصل والسوشيال"
        hint="أرقام وروابط تظهر للعميل ليتواصل معك."
        status={<Status ok={socialCount > 0} okText={`${socialCount} مضافة`} badText="غير مضافة" />}
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="رقم الهاتف">
            <input value={s.phone} onChange={(e) => set({ phone: e.target.value })} dir="ltr" inputMode="tel" placeholder="01012345678" className={ltr} />
          </Field>
          <Field label="رقم واتساب">
            <div className="relative">
              <SiWhatsapp className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#25D366]" />
              <input value={s.whatsapp} onChange={(e) => set({ whatsapp: e.target.value })} dir="ltr" inputMode="tel" placeholder="01012345678" className={cn(ltr, 'pl-9')} />
            </div>
          </Field>
          <Field label="البريد الإلكتروني">
            <input value={s.email} onChange={(e) => set({ email: e.target.value })} dir="ltr" inputMode="email" placeholder="hello@store.com" className={ltr} />
          </Field>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {(
            [
              ['facebook', 'فيسبوك', <SiFacebook key="f" className="w-4 h-4 text-[#0866FF]" />, 'facebook.com/yourstore'],
              ['instagram', 'إنستجرام', <SiInstagram key="i" className="w-4 h-4 text-[#E4405F]" />, 'instagram.com/yourstore'],
              ['tiktok', 'تيك توك', <SiTiktok key="t" className="w-4 h-4 text-[#17212F]" />, 'tiktok.com/@yourstore'],
            ] as const
          ).map(([k, label, icon, ph]) => (
            <Field key={k} label={label}>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2">{icon}</span>
                <input value={s.social[k]} onChange={(e) => set({ social: { ...s.social, [k]: e.target.value.trim() } })} dir="ltr" placeholder={ph} className={cn(ltr, 'pl-9')} />
              </div>
            </Field>
          ))}
        </div>
        <Field label="عنوان المتجر (اختياري)">
          <input value={s.address} onChange={(e) => set({ address: e.target.value })} className={inputCls} />
        </Field>
      </Section>

      <Section
        id="domain"
        open={open}
        setOpen={setOpen}
        icon={Globe}
        title="نطاق خاص (اختياري)"
        hint="إذا كان لديك نطاق خاص بك، يمكنك أن تجعل متجرك يفتح عليه."
        status={<Status ok={!!s.customDomain.trim()} okText="مضاف" badText="غير مضاف" />}
      >
        <Field label="النطاق" hint="اكتب النطاق دون https، مثل shop.example.com.">
          <input value={s.customDomain} onChange={(e) => set({ customDomain: e.target.value.toLowerCase().replace(/^https?:\/\//, '').replace(/\s|\/.*/g, '') })} dir="ltr" placeholder="shop.example.com" className={cn(ltr, 'font-mono max-w-md')} />
        </Field>
        {s.customDomain.trim() && (
          <div className="motion-enter rounded-container border border-[#E1E7EE] bg-[#F7F9FB] p-3 space-y-2 text-xs">
            <span className="block font-bold text-[#17212F] pb-1.5 border-b border-[#00A844]/30">أضف هذا السجل في لوحة النطاق لدى مزوّدك</span>
            <div className="grid grid-cols-3 gap-2 text-center" dir="ltr">
              {[
                ['Type', 'CNAME'],
                ['Name', s.customDomain.split('.').length > 2 ? s.customDomain.split('.')[0] : '@'],
                ['Value', s.link.split('/')[0]],
              ].map(([k, v]) => (
                <div key={k}>
                  <span className="block text-[11px] text-[#526174]">{k}</span>
                  <span className="block font-bold font-mono text-[#17212F]">{v}</span>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-[#68778A]">قد يستغرق تفعيل النطاق حتى 24 ساعة بعد إضافة السجل. يبقى رابط المتجر الأساسي يعمل دائمًا.</p>
          </div>
        )}
      </Section>
    </div>
  );
};
