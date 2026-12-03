import React, { useRef, useState } from 'react';
import { Collapse } from '@/components/ui/collapse';
import { Check, ChevronDown, Copy, ExternalLink, Globe, ImagePlus, Info, Megaphone, Phone, ScrollText, Store, X, type LucideIcon } from 'lucide-react';
import { SiFacebook, SiInstagram, SiTiktok, SiWhatsapp } from 'react-icons/si';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import type { StoreSettings as Settings } from '@/lib/settings-store';
import { Field, inputCls, textareaCls, type FieldErrors } from '@/components/common/form';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { useImageUpload } from '@/hooks/use-image-upload';
import { IMAGE_ACCEPT } from '@/lib/images';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { SettingsCard } from './SettingsCard';
import { CustomDomainPanel } from './CustomDomainPanel';
import { storeAddress, useStoreDomain } from '@/lib/api/domain-api';

type StoreData = Settings['store'];

const ltr = cn(inputCls, 'text-right');
const NO_ERRORS: FieldErrors = {};

/** A settings section that opens like an accordion; the status on the right summarizes it. */
const Section: React.FC<{
  id: string;
  open: string | null;
  setOpen: (id: string | null) => void;
  icon: LucideIcon;
  title: string;
  hint: string;
  status?: React.ReactNode;
  children: React.ReactNode;
}> = ({ id, open, setOpen, icon: Icon, title, hint, status, children }) => {
  const isOpen = open === id;
  return (
    <section className={cn('motion-enter bg-white rounded-surface border shadow-xs overflow-hidden', isOpen ? 'border-[#D4D4D4]' : 'border-[#D4D4D4]')}>
      <button
        type="button"
        onClick={() => setOpen(isOpen ? null : id)}
        aria-expanded={isOpen}
        className="w-full flex items-center gap-3 p-4 text-right cursor-pointer hover:bg-[#FFFFFF]"
      >
        <span className={cn('w-9 h-9 rounded-icon flex items-center justify-center shrink-0', isOpen ? 'bg-[#000000] text-[#1ED760]' : 'bg-[#000000] text-[#000000]')}>
          <Icon className="w-4 h-4" />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-bold text-[#000000]">{title}</span>
          <span className="block text-xs text-[#000000] mt-0.5">{hint}</span>
        </span>
        {status}
        <ChevronDown className={cn('w-4 h-4 text-[#000000] shrink-0 transition-transform duration-200', isOpen && 'rotate-180 text-[#000000]')} />
      </button>
      <Collapse open={isOpen}>
        <div className="px-4 pb-4 pt-3 space-y-4 border-t border-[#D4D4D4]">{children}</div>
      </Collapse>
    </section>
  );
};

const Status: React.FC<{ ok: boolean; okText: string; badText: string }> = ({ ok, okText, badText }) => (
  <span className={cn('shrink-0 px-2 py-0.5 rounded-badge text-[11px] font-bold', ok ? 'bg-[#F2F2F2] text-[#000000]' : 'bg-[#F2F2F2] text-[#000000]')}>
    {ok ? okText : badText}
  </span>
);

/** Store settings tab: storefront on/off and its fixed link, then collapsible sections. */
export const StoreSettings: React.FC<{ s: StoreData; set: (p: Partial<StoreData>) => void; errors?: FieldErrors }> = ({ s, set, errors = NO_ERRORS }) => {
  // A save error opens the section that holds its field, so the error shows under it.
  const errorSection = errors.storeName ? 'info' : errors.phone || errors.whatsapp || errors.email ? 'contact' : null;
  const [open, setOpen] = useState<string | null>(errorSection);
  const [seenErrors, setSeenErrors] = useState(errors);
  if (errors !== seenErrors) {
    setSeenErrors(errors);
    if (errorSection) setOpen(errorSection);
  }
  // The store's own domain is saved through its own route (custom domains), not the page's button.
  const { domain, setDomain } = useStoreDomain();
  const { copy, isCopied } = useCopyToClipboard();
  const copied = isCopied();
  const logoRef = useRef<HTMLInputElement>(null);
  const { upload, uploading } = useImageUpload();
  const url = `https://${storeAddress(s.link, domain)}`;
  const onOwnDomain = domain?.status === 'active';
  const socialCount = [s.phone, s.whatsapp, s.email, s.social.facebook, s.social.instagram, s.social.tiktok].filter((x) => x.trim()).length;

  return (
    <div className="space-y-3">
      {/* Storefront on/off and link */}
      <SettingsCard
        title="تشغيل المتجر"
        hint="رابط متجرك ونطاقك الخاص، وتشغيل المتجر أو إيقافه."
        aside={
          <span className={cn('shrink-0 px-2 py-0.5 rounded-badge text-[11px] font-bold', s.active ? 'bg-[#F2F2F2] text-[#000000]' : 'bg-[#F2F2F2] text-[#000000]')}>
            {s.active ? 'يعمل' : 'متوقف'}
          </span>
        }
      >
        <div className="space-y-2">
          <span className="block text-xs font-bold text-[#000000]">رابط متجرك</span>
          <div className="flex flex-wrap gap-2">
            <input readOnly value={url} dir="ltr" aria-label="رابط متجرك" onFocus={(e) => e.target.select()} className={cn(ltr, 'flex-1 min-w-[14rem] bg-[#FFFFFF] font-mono')} />
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 rounded-control border border-[#D4D4D4] bg-white text-xs font-bold text-[#000000] hover:bg-[#F2F2F2] h-10"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              افتح المتجر
            </a>
            <button
              type="button"
              onClick={() => copy(url)}
              className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 rounded-control border border-[#1ED760] bg-white text-xs font-bold text-[#000000] hover:bg-[#F2F2F2] h-10 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#000000]" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'تم النسخ' : 'انسخ'}
            </button>
          </div>
          <p className="flex items-center gap-1.5 text-[11px] text-[#000000]">
            <Info className="w-3.5 h-3.5" />
            {onOwnDomain ? (
              <span>
                متجرك يفتح على نطاقك الخاص. الرابط الأساسي <span dir="ltr">{s.link}</span> ينتقل إليه تلقائيًا.
              </span>
            ) : (
              'يُكتب عنوان المتجر مرة واحدة عند التسجيل ولا يتغيّر.'
            )}
          </p>
        </div>

        <Switch
          checked={s.active}
          onChange={(v) => set({ active: v })}
          label="المتجر الإلكتروني يعمل"
          description="إذا أوقفته فسيُظهر الرابط أن المتجر غير موجود، وتتوقف الطلبات الجديدة. الطلبات السابقة لا تتأثر."
          className={cn('p-3 rounded-container border', s.active ? 'bg-[#FFFFFF] border-[#D4D4D4]' : 'bg-[#F2F2F2] border-[#000000]')}
        />

        {/* The store's own domain sits with its link: once it works it becomes the link above. */}
        <div className="space-y-3 pt-3 border-t border-[#D4D4D4]">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#000000]" />
            <span className="flex-1 text-sm text-[#000000]">نطاق خاص (اختياري)</span>
            <Status ok={domain?.status === 'active'} okText="يعمل" badText={domain ? 'قيد التفعيل' : 'غير مضاف'} />
          </div>
          <CustomDomainPanel domain={domain} setDomain={setDomain} />
        </div>
      </SettingsCard>

      <Section id="info" open={open} setOpen={setOpen} icon={Store} title="بيانات المتجر" hint="الاسم والنبذة وشريط الإعلان التي تظهر لعملائك.">
        <Field label="اسم المتجر" error={errors.storeName}>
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
          className="p-3 rounded-container bg-[#FFFFFF] border border-[#D4D4D4]"
        />
        <Collapse open={!!s.announcementEnabled} innerClassName="pt-3">
          <Field label="نص شريط الإعلان">
            <div className="relative">
              <Megaphone className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#000000]" />
              <input value={s.announcement} onChange={(e) => set({ announcement: e.target.value })} placeholder="شحن مجاني للطلبات فوق 1000 ج.م" className={cn(inputCls, 'pr-9')} />
            </div>
          </Field>
        </Collapse>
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
            <textarea
              value={s.shippingPolicy}
              onChange={(e) => set({ shippingPolicy: e.target.value })}
              rows={4}
              placeholder="يصل الطلب خلال 2 إلى 4 أيام عمل..."
              className={textareaCls}
            />
          </Field>
          <Field label="سياسة الاستبدال والاسترجاع">
            <textarea
              value={s.returnPolicy}
              onChange={(e) => set({ returnPolicy: e.target.value })}
              rows={4}
              placeholder="يمكن الاستبدال خلال 14 يومًا من الاستلام..."
              className={textareaCls}
            />
          </Field>
        </div>
      </Section>

      <Section
        id="logo"
        open={open}
        setOpen={setOpen}
        icon={ImagePlus}
        title="الشعار"
        hint="يظهر أعلى المتجر وفي تبويب المتصفح."
        status={<Status ok={!!s.logo} okText="موجود" badText="غير موجود" />}
      >
        <div className="flex items-center gap-3">
          {uploading > 0 ? (
            <div className="w-24 h-24 rounded-container border border-[#D4D4D4] bg-white flex items-center justify-center" aria-label="جارٍ رفع الشعار">
              <DotsSpinner />
            </div>
          ) : s.logo ? (
            <div className="relative w-24 h-24">
              <img src={s.logo} alt="شعار المتجر" className="w-full h-full object-contain rounded-container border border-[#D4D4D4] bg-white p-1" />
              <button
                type="button"
                onClick={() => set({ logo: undefined })}
                aria-label="حذف الشعار"
                className="absolute -top-1.5 -left-1.5 w-6 h-6 rounded-full bg-white border border-[#1ED760] text-[#000000] flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => logoRef.current?.click()}
              className="motion-micro w-24 h-24 rounded-container border border-dashed border-[#1ED760] bg-[#F2F2F2] hover:bg-[#F2F2F2] text-[#000000] flex flex-col items-center justify-center gap-1 text-xs font-bold cursor-pointer"
            >
              <ImagePlus className="w-5 h-5" />
              أضف الشعار
            </button>
          )}
          <span className="text-[11px] text-[#000000]">يُفضّل PNG بخلفية شفافة، ومربع الشكل ليظهر جيدًا في تبويب المتصفح.</span>
          <input
            ref={logoRef}
            type="file"
            accept={IMAGE_ACCEPT}
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void upload([f]).then(([logo]) => logo && set({ logo }));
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
          <Field label="رقم الهاتف" error={errors.phone}>
            <input value={s.phone} onChange={(e) => set({ phone: e.target.value })} dir="ltr" inputMode="tel" placeholder="مثال: 01012345678" className={ltr} />
          </Field>
          <Field label="رقم واتساب" error={errors.whatsapp}>
            <div className="relative">
              <SiWhatsapp className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#25D366]" />
              <input value={s.whatsapp} onChange={(e) => set({ whatsapp: e.target.value })} dir="ltr" inputMode="tel" placeholder="مثال: 01012345678" className={cn(ltr, 'pl-9')} />
            </div>
          </Field>
          <Field label="البريد الإلكتروني" error={errors.email}>
            <input value={s.email} onChange={(e) => set({ email: e.target.value })} dir="ltr" inputMode="email" placeholder="hello@store.com" className={ltr} />
          </Field>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {(
            [
              ['facebook', 'فيسبوك', <SiFacebook key="f" className="w-4 h-4 text-[#0866FF]" />, 'facebook.com/yourstore'],
              ['instagram', 'إنستجرام', <SiInstagram key="i" className="w-4 h-4 text-[#E4405F]" />, 'instagram.com/yourstore'],
              ['tiktok', 'تيك توك', <SiTiktok key="t" className="w-4 h-4 text-[#000000]" />, 'tiktok.com/@yourstore'],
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
    </div>
  );
};
