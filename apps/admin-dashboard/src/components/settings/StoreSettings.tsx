import React, { useRef, useState } from 'react';
import { Collapse } from '@/components/ui/collapse';
import { Check, Copy, ExternalLink, Globe, ImagePlus, Info, Link2, Megaphone, Phone, Power, ScrollText, Store, X, type LucideIcon } from 'lucide-react';
import { FacebookIcon, InstagramIcon, TikTokIcon, WhatsAppIcon } from '@/components/common/BrandIcons';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import type { StoreSettings as Settings } from '@/lib/settings-store';
import { Field, SectionActions, inputCls, textareaCls, type FieldErrors } from '@/components/common/form';
import type { SectionOf } from '@/lib/section-save';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { useImageUpload } from '@/hooks/use-image-upload';
import { IMAGE_ACCEPT } from '@/lib/images';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { Card } from '@/components/ui/card';
import { CustomDomainPanel } from './CustomDomainPanel';
import { OldLinksPanel } from './OldLinksPanel';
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
    <Card
      icon={Icon}
      title={title}
      description={hint}
      aside={status}
      open={isOpen}
      onToggle={() => setOpen(isOpen ? null : id)}
      className={isOpen ? 'border-[var(--c-brand)]/40' : undefined}
    >
      {children}
    </Card>
  );
};

const Status: React.FC<{ ok: boolean; okText: string; badText: string }> = ({ ok, okText, badText }) => (
  <span
    className={cn(
      'shrink-0 px-2 py-0.5 rounded-badge text-[11px] font-bold',
      ok ? 'bg-[var(--c-brand-soft)] text-[var(--c-brand)]' : 'bg-[var(--c-brand-soft)] text-[var(--c-text-2)]',
    )}
  >
    {ok ? okText : badText}
  </span>
);

/** Store settings tab: storefront on/off and its fixed link, then collapsible sections. */
export const StoreSettings: React.FC<{
  s: StoreData;
  set: (p: Partial<StoreData>) => void;
  errors?: FieldErrors;
  /** Asks the settings page for the save row of one container here. */
  section: SectionOf<StoreData>;
  validateInfo: () => boolean;
  validateContact: () => boolean;
}> = ({ s, set, errors = NO_ERRORS, section, validateInfo, validateContact }) => {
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

  // One save per container (owner, 2026-12-04): each sits at the end of its own container.
  const runSection = section('run', ['active']);
  const infoSection = section('info', ['name', 'bio', 'announcementEnabled', 'announcement'], validateInfo);
  const policiesSection = section('policies', ['shippingPolicy', 'returnPolicy']);
  const logoSection = section('logo', ['logo']);
  const contactSection = section('contact', ['phone', 'whatsapp', 'email', 'social', 'address'], validateContact);

  return (
    <div className="space-y-3">
      {/* Storefront on/off and link */}
      <Card
        icon={Power}
        title="تشغيل المتجر"
        description="رابط متجرك ونطاقك الخاص، وتشغيل المتجر أو إيقافه."
        aside={
          <span
            className={cn('shrink-0 px-2 py-0.5 rounded-badge text-[11px] font-bold', s.active ? 'bg-[var(--c-brand-soft)] text-[var(--c-brand)]' : 'bg-rose-50 text-rose-700')}
          >
            {s.active ? 'يعمل' : 'متوقف'}
          </span>
        }
      >
        <div className="space-y-2">
          <span className="block text-xs font-bold text-[var(--c-text-2)]">رابط متجرك</span>
          <div className="flex flex-wrap gap-2">
            <input
              readOnly
              value={url}
              dir="ltr"
              aria-label="رابط متجرك"
              onFocus={(e) => e.target.select()}
              className={cn(ltr, 'flex-1 min-w-[14rem] bg-[var(--c-surface-2)] font-mono')}
            />
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 rounded-control border border-[var(--c-line)] bg-[var(--c-surface)] text-xs font-bold text-[var(--c-text)] hover:bg-[var(--c-brand-soft)] h-10"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              افتح المتجر
            </a>
            <button
              type="button"
              onClick={() => copy(url)}
              className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 rounded-control border border-[var(--c-line-strong)] bg-[var(--c-surface)] text-xs font-bold text-[var(--c-text)] hover:bg-[var(--c-brand-soft)] h-10 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[var(--c-brand)]" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'تم النسخ' : 'انسخ'}
            </button>
          </div>
          <p className="flex items-center gap-1.5 text-[11px] text-[var(--c-muted)]">
            <Info className="w-3.5 h-3.5" />
            {onOwnDomain ? (
              <span>
                متجرك يفتح على نطاقك الخاص. الرابط الأساسي <span dir="ltr">{storeAddress(s.link)}</span> ينتقل إليه تلقائيًا.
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
          className={cn('p-3 rounded-container border', s.active ? 'bg-[var(--c-surface-2)] border-[var(--c-line)]' : 'bg-rose-50 border-rose-200')}
        />

        {/* The store's own domain sits with its link: once it works it becomes the link above. */}
        <div className="space-y-3 pt-3 border-t border-[var(--c-line)]">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-[var(--c-brand)]" />
            <span className="flex-1 text-sm text-[var(--c-text)]">نطاق خاص (اختياري)</span>
            <Status
              ok={domain?.status === 'active'}
              okText="يعمل"
              badText={domain?.status === 'failed' ? 'تعذّر التفعيل' : domain?.status === 'ready' ? 'جاهز للنقل' : domain ? 'قيد التفعيل' : 'غير مضاف'}
            />
          </div>
          <CustomDomainPanel domain={domain} setDomain={setDomain} />
        </div>

        <SectionActions saveLabel="حفظ تشغيل المتجر" section={runSection} />
      </Card>

      <Section
        id="old-links"
        open={open}
        setOpen={setOpen}
        icon={Link2}
        title="الروابط القديمة"
        hint="لمن نقل متجره من موقع آخر: من يفتح رابطًا قديمًا من جوجل أو إعلان ينتقل إلى صفحته هنا."
      >
        <OldLinksPanel />
      </Section>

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
          className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
        />
        <Collapse open={!!s.announcementEnabled} innerClassName="pt-3">
          <Field label="نص شريط الإعلان">
            <div className="relative">
              <Megaphone className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--c-brand)]" />
              <input value={s.announcement} onChange={(e) => set({ announcement: e.target.value })} placeholder="شحن مجاني للطلبات فوق 1000 ج.م" className={cn(inputCls, 'pr-9')} />
            </div>
          </Field>
        </Collapse>

        <SectionActions saveLabel="حفظ بيانات المتجر" section={infoSection} />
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

        <SectionActions saveLabel="حفظ السياسات" section={policiesSection} />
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
            <div className="w-24 h-24 rounded-container border border-[var(--c-line)] bg-[var(--c-surface)] flex items-center justify-center" aria-label="جارٍ رفع الشعار">
              <DotsSpinner />
            </div>
          ) : s.logo ? (
            <div className="relative w-24 h-24">
              <img src={s.logo} alt="شعار المتجر" className="w-full h-full object-contain rounded-container border border-[var(--c-line)] bg-[var(--c-surface)] p-1" />
              <button
                type="button"
                onClick={() => set({ logo: undefined })}
                aria-label="حذف الشعار"
                className="absolute -top-1.5 -left-1.5 w-6 h-6 rounded-icon bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-rose-600 flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => logoRef.current?.click()}
              className="motion-micro w-24 h-24 rounded-container border border-dashed border-[var(--c-brand)] bg-[var(--c-brand-soft)]/40 hover:bg-[var(--c-brand-soft)] text-[var(--c-brand)] flex flex-col items-center justify-center gap-1 text-xs font-bold cursor-pointer"
            >
              <ImagePlus className="w-5 h-5" />
              أضف الشعار
            </button>
          )}
          <span className="text-[11px] text-[var(--c-muted)]">يُفضّل PNG بخلفية شفافة، ومربع الشكل ليظهر جيدًا في تبويب المتصفح.</span>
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

        <SectionActions saveLabel="حفظ الشعار" section={logoSection} />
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
              <WhatsAppIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#25D366]" />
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
              ['facebook', 'فيسبوك', <FacebookIcon key="f" className="w-4 h-4 text-[#0866FF]" />, 'facebook.com/yourstore'],
              ['instagram', 'إنستجرام', <InstagramIcon key="i" className="w-4 h-4 text-[#E4405F]" />, 'instagram.com/yourstore'],
              ['tiktok', 'تيك توك', <TikTokIcon key="t" className="w-4 h-4 text-[var(--c-text)]" />, 'tiktok.com/@yourstore'],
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

        <SectionActions saveLabel="حفظ بيانات التواصل" section={contactSection} />
      </Section>
    </div>
  );
};
