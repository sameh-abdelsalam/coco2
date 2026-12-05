import React, { useEffect, useState } from 'react';
import { ChevronDown, Megaphone, Send } from 'lucide-react';
import { SiGoogle } from 'react-icons/si';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { Field, SectionActions, inputCls, type FieldErrors } from '@/components/common/form';
import { StatusPill } from '@/components/common/StatusPill';
import type { AdPlatform, PixelSetting } from '@/lib/settings-store';
import { Card } from '@/components/ui/card';
import type { SectionOf } from '@/lib/section-save';
import { MetaAutoConnect } from './MetaAutoConnect';
import { GOOGLE_OFFLINE_FIELDS, PLATFORMS, PLATFORM_NAME, isConnected, type Tracking, type TrackingCardProps } from './tracking-config';
import { testPlatform } from '@/lib/api/ads-api';

const ltr = cn(inputCls, 'text-right font-mono');
const switchBox = 'p-2.5 rounded-container bg-white border border-[#C8C8C8]';

/** Collapsible platform row: icon tile, name and hint, connection pill; opens its settings below. */
function PlatformRow({
  icon,
  name,
  hint,
  connected,
  browserOnly = false,
  open,
  onToggle,
  withChevron = true,
  children,
}: {
  icon: React.ReactNode;
  name: string;
  hint: React.ReactNode;
  connected: boolean;
  /** Pixel saved without its access token: the browser sends, the server does not (review G-2). */
  browserOnly?: boolean;
  open: boolean;
  onToggle: () => void;
  withChevron?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={cn('rounded-container border', open ? 'border-[#0F9D58]/40 bg-[#F4FBF7]' : 'border-[#C8C8C8] bg-[#F4FBF7]')}>
      <button type="button" onClick={onToggle} aria-expanded={withChevron ? open : undefined} className="w-full flex items-center gap-3 p-3 text-right cursor-pointer">
        <span className="w-10 h-10 rounded-icon bg-white border border-[#C8C8C8] flex items-center justify-center shrink-0">{icon}</span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-bold text-[#333333]">{name}</span>
          <span className="block text-[11px] text-[#737373] mt-0.5 leading-relaxed">{hint}</span>
        </span>
        <StatusPill ok={connected} okText={browserOnly ? 'مربوط من المتصفح فقط، بلا إرسال من المنصة' : 'مربوط'} badText="غير مربوط" />
        {withChevron && <ChevronDown className={cn('w-4 h-4 text-[#555555] shrink-0 transition-transform duration-200', open && 'rotate-180 text-[#0F9D58]')} />}
      </button>
      {open && <div className="motion-enter px-3 pb-3 space-y-3">{children}</div>}
    </div>
  );
}

interface PlatformsCardProps extends Omit<TrackingCardProps, 'section'> {
  /** One save per platform row (owner 2026-12-06): each row saves only its own platform. */
  sectionOf: SectionOf<Tracking>;
  /** Checks one platform before its save. */
  validate: (platform: AdPlatform) => boolean;
  openPlatform?: AdPlatform | null;
  onPlatformOpened?: () => void;
  /** Save errors keyed tracking-<platform>; the first platform with an error opens so its field shows. */
  errors?: FieldErrors;
}

/** A key field: the saved key never comes back from the server; typing replaces it, and it can be removed. */
function SecretField({
  label,
  hint,
  value,
  saved,
  onChange,
  onClear,
}: {
  label: string;
  hint: string;
  value: string;
  saved: boolean;
  onChange: (v: string) => void;
  onClear: () => void;
}) {
  return (
    <Field label={label} hint={hint}>
      <div className="flex items-center gap-2">
        <input
          type="password"
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value.trim())}
          placeholder={saved ? 'محفوظ، اكتب رمزًا جديدًا لتغييره' : ''}
          dir="ltr"
          className={ltr}
        />
        {saved && !value && (
          <button
            type="button"
            onClick={onClear}
            className="motion-micro shrink-0 px-3 py-2 rounded-control border border-rose-300 text-rose-700 bg-white text-xs font-bold cursor-pointer"
          >
            حذف
          </button>
        )}
      </div>
    </Field>
  );
}

/** Card 1: connects ad platforms and can open a platform directly from an event-error action. */
export function PlatformsCard({ t, set, openPlatform, onPlatformOpened, errors = {}, sectionOf, validate }: PlatformsCardProps) {
  const [openRow, setOpenRow] = useState<AdPlatform | 'googleOffline' | null>(null);
  const firstError = PLATFORMS.find((p) => errors['tracking-' + p.key])?.key;
  useEffect(() => {
    if (firstError) setOpenRow(firstError);
  }, [firstError, errors]);
  const toggle = (row: AdPlatform | 'googleOffline') => setOpenRow(openRow === row ? null : row);
  const setPixel = (k: AdPlatform, p: Partial<PixelSetting>) => set({ [k]: { ...t[k], ...p } } as Partial<typeof t>);
  const offline = t.googleOffline;

  useEffect(() => {
    if (!openPlatform) return;
    setOpenRow(openPlatform);
    onPlatformOpened?.();
  }, [openPlatform, onPlatformOpened]);

  return (
    <Card icon={Megaphone} title="ربط منصات الإعلانات" description="ميتا بالربط التلقائي. تيك توك وسناب شات وجوجل يُكتب لها معرّف البكسل ومفتاح الأحداث من حساب كل منصة.">
      <div className="space-y-2">
        {PLATFORMS.map((p) => {
          const v = t[p.key];
          const isGoogle = p.key === 'google';
          // Meta connects only automatically (owner, 2026-12-06): no pixel typed by hand.
          if (p.key === 'meta')
            return (
              <PlatformRow
                key={p.key}
                icon={p.icon}
                name={p.name}
                hint={v.source === 'meta' ? 'مربوطة بالربط التلقائي من Meta.' : 'تسجيل دخول واحد بحساب فيسبوك يضبط البكسل ومفتاح الأحداث تلقائيًا.'}
                connected={v.source === 'meta'}
                open={openRow === p.key}
                onToggle={() => toggle(p.key)}
              >
                <MetaAutoConnect />
              </PlatformRow>
            );
          return (
            <PlatformRow
              key={p.key}
              icon={p.icon}
              name={p.name}
              hint={p.hint}
              connected={isConnected(v)}
              browserOnly={isConnected(v) && !v.tokenSaved && !v.token}
              open={openRow === p.key}
              onToggle={() => toggle(p.key)}
            >
              <Switch checked={v.enabled} onChange={(on) => setPixel(p.key, { enabled: on })} label="تفعيل التتبع لهذه المنصة" className={switchBox} />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Field label={isGoogle ? 'معرّف القياس في Analytics 4' : 'معرّف البكسل (Pixel ID)'} error={errors['tracking-' + p.key]}>
                  <input
                    value={v.id}
                    onChange={(e) => setPixel(p.key, { id: e.target.value.trim() })}
                    dir="ltr"
                    placeholder={isGoogle ? 'G-XXXXXXXXXX' : '123456789012345'}
                    className={ltr}
                  />
                </Field>
                <SecretField
                  label={isGoogle ? 'سر واجهة القياس (API Secret)' : 'رمز الوصول (Access Token)'}
                  hint={
                    isGoogle
                      ? 'من Analytics: المسؤول > مصادر البيانات > أسرار واجهة Measurement Protocol.'
                      : `يُستخدم لإرسال الأحداث من ${PLATFORM_NAME}. يُحفظ بأمان ولا يظهر بعد الحفظ.`
                  }
                  value={v.token ?? ''}
                  saved={!!v.tokenSaved}
                  onChange={(token) => setPixel(p.key, { token })}
                  onClear={() => setPixel(p.key, { token: '', tokenSaved: false })}
                />
                {isGoogle && (
                  <>
                    <Field label="معرّف تحويل إعلانات جوجل (اختياري)">
                      <input
                        value={v.adsConversionId ?? ''}
                        onChange={(e) => setPixel(p.key, { adsConversionId: e.target.value.trim() })}
                        dir="ltr"
                        placeholder="AW-123456789/AbCdEf"
                        className={ltr}
                      />
                    </Field>
                    <Field label="حاوية Tag Manager (اختياري)">
                      <input value={v.gtmId ?? ''} onChange={(e) => setPixel(p.key, { gtmId: e.target.value.trim() })} dir="ltr" placeholder="GTM-XXXXXXX" className={ltr} />
                    </Field>
                  </>
                )}
                {p.key === 'tiktok' && (
                  <Field label="كود الأحداث التجريبية (اختياري)" hint="من مدير الأحداث في المنصة. أثناء وجوده تذهب الأحداث إلى عرض التجربة فقط، فاحذفه بعد التأكد.">
                    <input value={v.testCode ?? ''} onChange={(e) => setPixel(p.key, { testCode: e.target.value.trim() })} dir="ltr" placeholder="TEST12345" className={ltr} />
                  </Field>
                )}
              </div>
              <Switch
                checked={v.serverEvents}
                onChange={(on) => setPixel(p.key, { serverEvents: on })}
                label={`إرسال الأحداث من ${PLATFORM_NAME} أيضًا`}
                description="يصل كل حدث من المتصفح ومن المنصة برقم واحد، فتحسبه المنصة مرة واحدة ولا يضيع مع مانعات الإعلانات."
                className={switchBox}
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => testPlatform(p.key)}
                  className="motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-2 rounded-control border border-[#A8A8A8] bg-white text-xs font-bold text-[#333333] cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5 text-[#0F9D58]" />
                  إرسال حدث تجريبي
                </button>
                <span className="text-[11px] text-[#737373]">احفظ الإعدادات أولًا، ثم تظهر نتيجة التجربة في سجل الأحداث.</span>
              </div>
              <SectionActions saveLabel={`حفظ ${p.name}`} section={sectionOf(p.key, [p.key], () => validate(p.key))} />
            </PlatformRow>
          );
        })}

        <PlatformRow
          icon={<SiGoogle className="w-5 h-5 text-[#34A853]" />}
          name="جوجل: التحويلات غير المتصلة (اختياري)"
          hint="لتتحسّن إعلانات جوجل على الطلبات المؤكدة والمسلّمة باستخدام gclid. تحتاج رمز مطوّر (Developer Token) من جوجل، وعميل OAuth ورمز تحديث (Refresh Token) من حسابك، وإجراء تحويل لكل نوع."
          connected={offline.enabled && !!offline.developerToken && !!offline.refreshToken}
          open={openRow === 'googleOffline'}
          onToggle={() => toggle('googleOffline')}
          withChevron={false}
        >
          <Switch checked={offline.enabled} onChange={(on) => set({ googleOffline: { ...offline, enabled: on } })} label="تفعيل التحويلات غير المتصلة" className={switchBox} />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {GOOGLE_OFFLINE_FIELDS.map(([k, label, secret]) => (
              <Field key={k} label={label}>
                <input
                  type={secret ? 'password' : 'text'}
                  autoComplete="off"
                  placeholder={secret && offline[`${k}Saved` as keyof typeof offline] ? 'محفوظ، اكتب قيمة جديدة لتغييره' : undefined}
                  value={offline[k]}
                  onChange={(e) => set({ googleOffline: { ...offline, [k]: e.target.value.trim() } })}
                  dir="ltr"
                  className={ltr}
                />
              </Field>
            ))}
          </div>
          <SectionActions saveLabel="حفظ التحويلات غير المتصلة" section={sectionOf('googleOffline', ['googleOffline'])} />
        </PlatformRow>
      </div>
    </Card>
  );
}
