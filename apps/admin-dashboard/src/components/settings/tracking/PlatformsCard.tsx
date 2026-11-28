import React, { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { SiGoogle } from 'react-icons/si';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { Field, inputCls, type FieldErrors } from '@/components/common/form';
import { StatusPill } from '@/components/common/StatusPill';
import type { AdPlatform, PixelSetting } from '@/lib/settings-store';
import { SettingsCard } from '../SettingsCard';
import { GOOGLE_OFFLINE_FIELDS, PLATFORMS, PLATFORM_NAME, isConnected, type TrackingCardProps } from './tracking-config';

const ltr = cn(inputCls, 'text-right font-mono');
const switchBox = 'p-2.5 rounded-container bg-white border border-[#E6E6E6]';

/** Collapsible platform row: icon tile, name and hint, connection pill; opens its settings below. */
function PlatformRow({
  icon,
  name,
  hint,
  connected,
  open,
  onToggle,
  withChevron = true,
  children,
}: {
  icon: React.ReactNode;
  name: string;
  hint: React.ReactNode;
  connected: boolean;
  open: boolean;
  onToggle: () => void;
  withChevron?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={cn('rounded-container border', open ? 'border-[#1E45FB]/40 bg-[#F5F7FF]' : 'border-[#E6E6E6] bg-[#F5F7FF]')}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={withChevron ? open : undefined}
        className="w-full flex items-center gap-3 p-3 text-right cursor-pointer"
      >
        <span className="w-10 h-10 rounded-icon bg-white border border-[#E6E6E6] flex items-center justify-center shrink-0">{icon}</span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-bold text-[#333333]">{name}</span>
          <span className="block text-[12.5px] text-[#737373] mt-0.5 leading-relaxed">{hint}</span>
        </span>
        <StatusPill ok={connected} okText="مربوط" badText="غير مربوط" />
        {withChevron && (
          <ChevronDown className={cn('w-4 h-4 text-[#555555] shrink-0 transition-transform duration-200', open && 'rotate-180 text-[#1E45FB]')} />
        )}
      </button>
      {open && <div className="motion-enter px-3 pb-3 space-y-3">{children}</div>}
    </div>
  );
}

interface PlatformsCardProps extends TrackingCardProps {
  openPlatform?: AdPlatform | null;
  onPlatformOpened?: () => void;
  /** Save errors keyed tracking-<platform>; the first platform with an error opens so its field shows. */
  errors?: FieldErrors;
}

/** Card 1: connects ad platforms and can open a platform directly from an event-error action. */
export function PlatformsCard({ t, set, openPlatform, onPlatformOpened, errors = {} }: PlatformsCardProps) {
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
    <SettingsCard title="ربط منصات الإعلانات" hint="اربط كل منصة تعلن عليها لتصلها أحداث الزيارة والإضافة إلى السلة والشراء.">
      <div className="space-y-2">
        {PLATFORMS.map((p) => {
          const v = t[p.key];
          const isGoogle = p.key === 'google';
          return (
            <PlatformRow key={p.key} icon={p.icon} name={p.name} hint={p.hint} connected={isConnected(v)} open={openRow === p.key} onToggle={() => toggle(p.key)}>
              <Switch checked={v.enabled} onChange={(on) => setPixel(p.key, { enabled: on })} label="تفعيل التتبع لهذه المنصة" className={switchBox} />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Field label={isGoogle ? 'معرّف القياس في Analytics 4' : 'معرّف البكسل (Pixel ID)'} error={errors['tracking-' + p.key]}>
                  <input value={v.id} onChange={(e) => setPixel(p.key, { id: e.target.value.trim() })} dir="ltr" placeholder={isGoogle ? 'G-XXXXXXXXXX' : '123456789012345'} className={ltr} />
                </Field>
                {isGoogle ? (
                  <>
                    <Field label="معرّف تحويل إعلانات جوجل (اختياري)">
                      <input value={v.adsConversionId ?? ''} onChange={(e) => setPixel(p.key, { adsConversionId: e.target.value.trim() })} dir="ltr" placeholder="AW-123456789/AbCdEf" className={ltr} />
                    </Field>
                    <Field label="حاوية Tag Manager (اختياري)">
                      <input value={v.gtmId ?? ''} onChange={(e) => setPixel(p.key, { gtmId: e.target.value.trim() })} dir="ltr" placeholder="GTM-XXXXXXX" className={ltr} />
                    </Field>
                  </>
                ) : (
                  <Field label="رمز الوصول (Access Token)" hint={`يُستخدم لإرسال الشراء من ${PLATFORM_NAME}. احفظه في مكان آمن ولا تشاركه.`}>
                    <input type="password" autoComplete="off" value={v.token ?? ''} onChange={(e) => setPixel(p.key, { token: e.target.value.trim() })} dir="ltr" className={ltr} />
                  </Field>
                )}
              </div>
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
                  value={offline[k]}
                  onChange={(e) => set({ googleOffline: { ...offline, [k]: e.target.value.trim() } })}
                  dir="ltr"
                  className={ltr}
                />
              </Field>
            ))}
          </div>
        </PlatformRow>
      </div>
    </SettingsCard>
  );
}
