import React, { useRef } from 'react';
import { Collapse } from '@/components/ui/collapse';
import { Check, Copy, ExternalLink, Globe, ImagePlus, Info, Link2, Megaphone, Phone, Power, Share2, Store, X } from 'lucide-react';
import { FacebookIcon, InstagramIcon, TikTokIcon, WhatsAppIcon } from '@/components/common/BrandIcons';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import type { StoreSettings as Settings } from '@/lib/settings-store';
import { Field, inputCls, textareaCls, type FieldErrors } from '@/components/common/form';
import type { SectionOf } from '@/lib/section-save';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { useImageUpload } from '@/hooks/use-image-upload';
import { IMAGE_ACCEPT } from '@/lib/images';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { SettingsStep, SettingsSteps } from '@/components/common/SettingsSteps';
import { CustomDomainPanel } from './CustomDomainPanel';
import { OldLinksPanel } from './OldLinksPanel';
import { storeAddress, useStoreDomain } from '@/lib/api/domain-api';

type StoreData = Settings['store'];

const ltr = cn(inputCls, 'text-right');
const NO_ERRORS: FieldErrors = {};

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

const filled = (...values: string[]) => values.filter((v) => v.trim()).length;

/** Store settings tab: one step for each thing the customer sees of the store. */
export const StoreSettings: React.FC<{
  s: StoreData;
  /** The saved settings, for the closed heads. */
  was: StoreData;
  set: (p: Partial<StoreData>) => void;
  errors?: FieldErrors;
  /** Asks the settings page for the save row of one container here. */
  section: SectionOf<StoreData>;
  validateInfo: () => boolean;
  validateContact: () => boolean;
  validateSocial: () => boolean;
}> = ({ s, was, set, errors = NO_ERRORS, section, validateInfo, validateContact, validateSocial }) => {
  // The store's own domain is saved through its own route (custom domains), not the page's button.
  const { domain, setDomain } = useStoreDomain();
  const { copy, isCopied } = useCopyToClipboard();
  const copied = isCopied();
  const logoRef = useRef<HTMLInputElement>(null);
  const { upload, uploading } = useImageUpload();
  const url = `https://${storeAddress(s.link, domain)}`;
  const onOwnDomain = domain?.status === 'active';

  // One save per container (owner, 2026-12-04): each sits at the end of its own container.
  const runSection = section('run', ['active']);
  const infoSection = section('info', ['name', 'bio'], validateInfo);
  const announcementSection = section('announcement', ['announcementEnabled', 'announcement']);
  const logoSection = section('logo', ['logo']);
  const contactSection = section('contact', ['phone', 'whatsapp', 'email', 'address'], validateContact);
  const socialSection = section('social', ['social'], validateSocial);

  return (
    <SettingsSteps first="link">
      <SettingsStep
        id="link"
        icon={Globe}
        title="رابط المتجر"
        description="أين يفتح العميل متجرك؟"
        value={storeAddress(s.link, domain)}
        example="بعد ربط نطاقك الخاص يفتح المتجر من mystore.com بدل الرابط الأساسي."
        affects="العنوان الذي يراه العميل في المتصفح وفي الرسائل المرسلة إليه."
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
      </SettingsStep>
      <SettingsStep
        id="run"
        icon={Power}
        title="تشغيل المتجر"
        description="هل يستقبل المتجر الطلبات الآن؟"
        value={was.active ? 'يعمل' : 'متوقف'}
        example="أوقفه أثناء الجرد أو الإجازة، ثم شغّله من هنا."
        affects="صفحات المتجر والطلبات الجديدة منه. الطلبات السابقة لا تتأثر."
        section={runSection}
      >
        <Switch
          checked={s.active}
          onChange={(v) => set({ active: v })}
          label="المتجر الإلكتروني يعمل"
          description="عند الإيقاف يرى الزائر أن المتجر غير متاح حاليًا، ولا يستقبل المتجر طلبات."
          className={cn('p-3 rounded-container border', s.active ? 'bg-[var(--c-surface-2)] border-[var(--c-line)]' : 'bg-rose-50 border-rose-200')}
        />
      </SettingsStep>
      <SettingsStep
        id="info"
        icon={Store}
        title="اسم المتجر ونبذته"
        description="ما اسم متجرك، وماذا يبيع؟"
        value={was.name || 'غير مكتوب'}
        example="الاسم «بيت الجلود»، والنبذة «حقائب ومحافظ جلد طبيعي»."
        affects="أعلى المتجر وأسفله ونتائج البحث، ورسائل العميل التي تحمل اسم المتجر."
        section={infoSection}
      >
        <Field label="اسم المتجر" error={errors.storeName}>
          <input value={s.name} onChange={(e) => set({ name: e.target.value })} className={inputCls} />
        </Field>
        <Field label="نبذة عن المتجر (اختياري)" hint="سطر أو سطران يعرّفان عملاءك بمتجرك.">
          <textarea value={s.bio} onChange={(e) => set({ bio: e.target.value })} rows={2} className={textareaCls} />
        </Field>
      </SettingsStep>
      <SettingsStep
        id="logo"
        icon={ImagePlus}
        title="الشعار"
        description="ما الشعار الذي يظهر أعلى المتجر؟"
        value={was.logo ? 'مضاف' : 'غير مضاف'}
        affects="أعلى المتجر وأيقونة تبويب المتصفح."
        section={logoSection}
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
      </SettingsStep>
      <SettingsStep
        id="contact"
        icon={Phone}
        title="بيانات التواصل"
        description="كيف يصل إليك العميل؟"
        value={`${filled(was.phone, was.whatsapp, was.email, was.address)} من 4 مضافة`}
        example="رقم واتساب 01012345678 يظهر في المتجر، فيبدأ العميل المحادثة منه."
        affects="أسفل كل صفحات المتجر."
        section={contactSection}
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="رقم الهاتف" error={errors.phone}>
            <input value={s.phone} onChange={(e) => set({ phone: e.target.value })} dir="ltr" inputMode="tel" placeholder="مثال: 01012345678" className={ltr} />
          </Field>
          <Field label="رقم واتساب" error={errors.whatsapp}>
            <div className="relative">
              <WhatsAppIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" />
              <input value={s.whatsapp} onChange={(e) => set({ whatsapp: e.target.value })} dir="ltr" inputMode="tel" placeholder="مثال: 01012345678" className={cn(ltr, 'pl-9')} />
            </div>
          </Field>
          <Field label="البريد الإلكتروني" error={errors.email}>
            <input value={s.email} onChange={(e) => set({ email: e.target.value })} dir="ltr" inputMode="email" placeholder="hello@store.com" className={ltr} />
          </Field>
        </div>
        <Field label="عنوان المتجر (اختياري)">
          <input value={s.address} onChange={(e) => set({ address: e.target.value })} className={inputCls} />
        </Field>
      </SettingsStep>
      <SettingsStep
        id="social"
        icon={Share2}
        title="حسابات التواصل الاجتماعي"
        description="ما روابط حساباتك؟"
        value={`${filled(was.social.facebook, was.social.instagram, was.social.tiktok)} من 3 مضافة`}
        example="إذا أُضيف رابط صفحة فيسبوك تظهر أيقونته أسفل المتجر، ويفتح العميل الصفحة منها."
        affects="أيقونات الحسابات في المتجر فقط. ربط الحسابات لاستقبال الرسائل من «ربط القنوات»."
        section={socialSection}
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {(
            [
              ['facebook', 'فيسبوك', <FacebookIcon key="f" className="w-4 h-4" />, 'facebook.com/yourstore'],
              ['instagram', 'إنستجرام', <InstagramIcon key="i" className="w-4 h-4" />, 'instagram.com/yourstore'],
              ['tiktok', 'تيك توك', <TikTokIcon key="t" className="w-4 h-4 text-[var(--c-text)]" />, 'tiktok.com/@yourstore'],
            ] as const
          ).map(([k, label, icon, ph]) => (
            <Field key={k} label={label} error={errors[k]}>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2">{icon}</span>
                <input value={s.social[k]} onChange={(e) => set({ social: { ...s.social, [k]: e.target.value.trim() } })} dir="ltr" placeholder={ph} className={cn(ltr, 'pl-9')} />
              </div>
            </Field>
          ))}
        </div>
      </SettingsStep>
      <SettingsStep
        id="announcement"
        icon={Megaphone}
        title="شريط الإعلان"
        description="هل تريد عرض سطر متحرك لعملائك في المتجر؟"
        value={was.announcementEnabled ? 'ظاهر' : 'مخفي'}
        example="شحن مجاني للطلبات فوق 1000 ج.م."
        affects="المتجر فقط. النص للعرض ولا يطبّق الخصم أو الشحن المجاني بنفسه."
        section={announcementSection}
      >
        <Switch
          checked={s.announcementEnabled}
          onChange={(v) => set({ announcementEnabled: v })}
          label="شريط الإعلان"
          description="يظهر النص في الشريط المتحرك وأعلى الصفحة الرئيسية."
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
      </SettingsStep>
      <SettingsStep
        id="old-links"
        icon={Link2}
        title="الروابط القديمة"
        description="هل نقلت متجرك من موقع آخر؟"
        value="اختياري"
        example="من يفتح رابط منتج قديم من جوجل ينتقل إلى المنتج نفسه هنا."
        affects="زوار الروابط القديمة فقط."
      >
        <OldLinksPanel />
      </SettingsStep>
    </SettingsSteps>
  );
};
