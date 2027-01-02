import { useRef } from 'react';
import { Check, Copy, ExternalLink, ImagePlus, Info, Store, X } from 'lucide-react';
import { FacebookIcon, InstagramIcon, TikTokIcon, WhatsAppIcon } from '@/components/common/BrandIcons';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import type { StoreSettings as Settings } from '@/lib/settings-store';
import { Field, inputCls, textareaCls, type FieldErrors } from '@/components/common/form';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { useImageUpload } from '@/hooks/use-image-upload';
import { IMAGE_ACCEPT } from '@/lib/images';
import { PHONE_ERROR, isEgyptMobile } from '@/lib/phone';
import { useSettingsDraft } from '@/lib/settings-draft';
import { isSocialAccount } from '@/lib/social-account';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { SettingFacts, SettingsStep, SettingsSteps, SubHead } from '@/components/common/SettingsSteps';
import { storeAddress, useStoreDomain } from '@/lib/api/domain-api';

type StoreData = Settings['store'];

const ltr = cn(inputCls, 'text-right');
const isMobile = (v: string) => !v.trim() || isEgyptMobile(v);

const check = (s: StoreData): FieldErrors => {
  const e: FieldErrors = {};
  if (!s.name.trim()) e.storeName = 'اكتب اسم المتجر.';
  if (!isMobile(s.phone)) e.phone = PHONE_ERROR;
  if (!isMobile(s.whatsapp)) e.whatsapp = PHONE_ERROR;
  if (s.email && !/^\S+@\S+\.\S+$/.test(s.email)) e.email = 'البريد الإلكتروني غير صحيح.';
  for (const [k, v] of Object.entries(s.social)) if (!isSocialAccount(k, v)) e[k] = 'اكتب اسم الحساب أو رابطه على نفس المنصة.';
  return e;
};

/** Settings > بيانات المتجر (owner, 2027-01-02): everything the customer sees of the store, in one card with one save. */
export function StoreSettings() {
  const { draft, setDraft, errors, show, partOf } = useSettingsDraft();
  const s = draft.store;
  const set = (p: Partial<StoreData>) => setDraft((d) => ({ ...d, store: { ...d.store, ...p } }));
  const { domain } = useStoreDomain();
  const { copy, isCopied } = useCopyToClipboard();
  const copied = isCopied();
  const logoRef = useRef<HTMLInputElement>(null);
  const { upload, uploading } = useImageUpload();
  const url = `https://${storeAddress(s.link, domain)}`;
  const onOwnDomain = domain?.status === 'active';

  return (
    <SettingsSteps>
      <SettingsStep
        id="store"
        icon={Store}
        title="بيانات المتجر"
        description="ما بيانات متجرك التي يراها العميل؟"
        section={partOf('store')('store', ['active', 'name', 'bio', 'logo', 'phone', 'whatsapp', 'email', 'address', 'social'], () => show(check(s)))}
      >
        <SubHead>رابط المتجر وتشغيله</SubHead>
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
                متجرك يفتح على الدومين الخاص بك. الرابط الأساسي <span dir="ltr">{storeAddress(s.link)}</span> ينتقل إليه تلقائيًا.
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
          description="عند الإيقاف يرى الزائر أن المتجر غير متاح حاليًا، ولا يستقبل المتجر طلبات."
          className={cn('p-3 rounded-container border', s.active ? 'bg-[var(--c-surface-2)] border-[var(--c-line)]' : 'bg-rose-50 border-rose-200')}
        />
        <SettingFacts example="أوقفه أثناء الجرد أو الإجازة، ثم شغّله من هنا." affects="صفحات المتجر والطلبات الجديدة منه. الطلبات السابقة لا تتأثر." />
        <SubHead>اسم المتجر ونبذته</SubHead>
        <Field label="اسم المتجر" error={errors.storeName}>
          <input value={s.name} onChange={(e) => set({ name: e.target.value })} className={inputCls} />
        </Field>
        <Field label="نبذة عن المتجر (اختياري)" hint="سطر أو سطران يعرّفان عملاءك بمتجرك.">
          <textarea value={s.bio} onChange={(e) => set({ bio: e.target.value })} rows={2} className={textareaCls} />
        </Field>
        <SettingFacts example="الاسم «بيت الجلود»، والنبذة «حقائب ومحافظ جلد طبيعي»." affects="أعلى المتجر وأسفله ونتائج البحث، ورسائل العميل التي تحمل اسم المتجر." />
        <SubHead>الشعار</SubHead>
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
        <SettingFacts affects="أعلى المتجر وأيقونة تبويب المتصفح." />
        <SubHead>بيانات التواصل</SubHead>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="رقم الهاتف" error={errors.phone}>
            <input value={s.phone} onChange={(e) => set({ phone: e.target.value })} dir="ltr" inputMode="tel" placeholder="مثال: 01012345678" className={ltr} />
          </Field>
          <Field label="رقم واتساب للتواصل" hint="يظهر للعملاء في المتجر فقط. الرقم الذي تُرسل منه الرسائل من صفحة «رقم واتساب»." error={errors.whatsapp}>
            <div className="relative">
              <WhatsAppIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" />
              <input value={s.whatsapp} onChange={(e) => set({ whatsapp: e.target.value })} dir="ltr" inputMode="tel" placeholder="مثال: 01012345678" className={cn(ltr, 'pl-9')} />
            </div>
          </Field>
          <Field label="البريد الإلكتروني" error={errors.email}>
            <input value={s.email} onChange={(e) => set({ email: e.target.value })} dir="ltr" inputMode="email" placeholder="hello@store.com" className={ltr} />
          </Field>
          <Field label="عنوان المتجر (اختياري)">
            <input value={s.address} onChange={(e) => set({ address: e.target.value })} className={inputCls} />
          </Field>
        </div>
        <SettingFacts example="رقم واتساب 01012345678 يظهر في المتجر، فيبدأ العميل المحادثة منه." affects="أسفل كل صفحات المتجر." />
        <SubHead>حسابات التواصل الاجتماعي</SubHead>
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
        <SettingFacts
          example="إذا أُضيف رابط صفحة فيسبوك تظهر أيقونته أسفل المتجر، ويفتح العميل الصفحة منها."
          affects="أيقونات الحسابات في المتجر فقط. ربط الحسابات لاستقبال الرسائل من «فيسبوك وإنستجرام»."
        />
      </SettingsStep>
    </SettingsSteps>
  );
}
