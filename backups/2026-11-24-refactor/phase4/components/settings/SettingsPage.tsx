import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Megaphone, MessageSquareCheck, Palette, Store, type LucideIcon } from 'lucide-react';
import { cn } from 'cn';
import { useCollection } from '@/lib/collection';
import { settingsStore, type StoreSettings as Settings } from '@/lib/settings-store';
import { TrackingSettings } from '@/components/settings/TrackingSettings';
import { ConfirmationSettings } from '@/components/settings/ConfirmationSettings';
import { StoreSettings } from '@/components/settings/StoreSettings';

const TRACKING_NAMES = { meta: 'ميتا', tiktok: 'تيك توك', google: 'جوجل', snapchat: 'سناب شات' } as const;

export const SETTINGS_TABS: { id: string; label: string; hint: string; icon: LucideIcon }[] = [
  { id: 'store', label: 'إعدادات المتجر', hint: 'التشغيل والرابط والبيانات والتواصل', icon: Store },
  { id: 'style', label: 'ستايل المتجر', hint: 'الخط وشكل الحواف والأزرار', icon: Palette },
  { id: 'tracking', label: 'تتبع الإعلانات', hint: 'بكسلات ميتا وتيك توك وجوجل وسناب شات', icon: Megaphone },
  { id: 'confirmation', label: 'تأكيد الطلبات', hint: 'ربط واتساب ورسائل التأكيد وقواعده', icon: MessageSquareCheck },
];

const Card: React.FC<{ title: string; hint?: string; children: React.ReactNode }> = ({ title, hint, children }) => (
  <section className="motion-enter bg-white rounded-surface border border-[#C5CED9] shadow-xs p-4 sm:p-5 space-y-4">
    <header className="pb-2 border-b border-[#00A844]/30">
      <h2 className="text-sm sm:text-base font-bold text-[#17212F]">{title}</h2>
      {hint && <p className="text-xs text-[#526174] mt-0.5">{hint}</p>}
    </header>
    {children}
  </section>
);

const Chips: React.FC<{ label: string; options: { id: string; label: string }[]; value: string; onChange: (id: string) => void }> = ({ label, options, value, onChange }) => (
  <div className="space-y-2">
    <span className="block text-xs font-bold text-[#526174]">{label}</span>
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            'motion-micro motion-press px-3 py-2 rounded-control text-xs font-bold border cursor-pointer',
            value === o.id ? 'bg-[#00A844] text-white border-transparent' : 'bg-white text-[#17212F] border-[#C5CED9] hover:bg-[#F1F4F7]',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  </div>
);

/** The starter store theme has fixed colors; the preview shows them as they are. */
const THEME_COLOR = '#17212F';
const isMobile = (v: string) => !v.trim() || /^01\d{9}$/.test(v.replace(/\D/g, ''));

/* ------------------------------ Tabs ------------------------------ */

const StyleTab: React.FC<{ s: Settings['style']; set: (p: Partial<Settings['style']>) => void; storeName: string }> = ({ s, set, storeName }) => {
  const radius = s.corners === 'sharp' ? '4px' : s.corners === 'soft' ? '10px' : '18px';
  return (
    <>
      <Card title="الخط وشكل العناصر">
        <Chips label="الخط" options={[{ id: 'thmanyah-serif', label: 'ثمانية سيريف' }, { id: 'thmanyah-sans', label: 'ثمانية سانس' }]} value={s.font} onChange={(v) => set({ font: v as Settings['style']['font'] })} />
        <Chips label="الحواف" options={[{ id: 'sharp', label: 'حادة' }, { id: 'soft', label: 'دائرية قليلًا' }, { id: 'round', label: 'دائرية' }]} value={s.corners} onChange={(v) => set({ corners: v as Settings['style']['corners'] })} />
        <Chips label="الأزرار" options={[{ id: 'filled', label: 'ممتلئة' }, { id: 'outline', label: 'بإطار' }]} value={s.buttonStyle} onChange={(v) => set({ buttonStyle: v as Settings['style']['buttonStyle'] })} />
      </Card>
      <Card title="معاينة" hint="شكل تقريبي لبطاقة منتج في متجرك.">
        <div
          className="max-w-xs border border-[#C5CED9] bg-white p-3 space-y-2"
          style={{ borderRadius: radius, fontFamily: s.font === 'thmanyah-sans' ? '"Thmanyah Sans"' : '"Thmanyah Serif Text"' }}
        >
          <div className="h-28 bg-[#F1F4F7]" style={{ borderRadius: radius }} />
          <p className="text-sm font-bold text-[#17212F]">قميص قطن أكسفورد</p>
          <p className="text-xs text-[#526174]">{storeName}</p>
          <p className="text-sm font-bold" style={{ color: THEME_COLOR }}>280 ج.م</p>
          <button
            type="button"
            className="w-full h-9 text-xs font-bold"
            style={
              s.buttonStyle === 'filled'
                ? { background: THEME_COLOR, color: '#fff', borderRadius: radius }
                : { border: `2px solid ${THEME_COLOR}`, color: THEME_COLOR, borderRadius: radius }
            }
          >
            أضف إلى السلة
          </button>
        </div>
      </Card>
    </>
  );
};

/* ------------------------------ Page ------------------------------ */

/** Settings with an inner side navigation; the tab comes from the URL (/settings/<tab>). */
export const SettingsPage: React.FC<{ tab?: string }> = ({ tab }) => {
  const navigate = useNavigate();
  const [list] = useCollection(settingsStore);
  const saved = list[0];
  const [draft, setDraft] = useState<Settings>(() => structuredClone(saved));
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const active = SETTINGS_TABS.find((t) => t.id === tab) ?? SETTINGS_TABS[0];
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  const save = () => {
    const e: string[] = [];
    if (!draft.store.name.trim()) e.push('اكتب اسم المتجر.');
    if (!isMobile(draft.store.phone)) e.push('رقم الهاتف يجب أن يكون 11 رقمًا يبدأ بالرقم 01.');
    if (!isMobile(draft.store.whatsapp)) e.push('رقم واتساب يجب أن يكون 11 رقمًا يبدأ بالرقم 01.');
    if (draft.store.email && !/^\S+@\S+\.\S+$/.test(draft.store.email)) e.push('البريد الإلكتروني غير صحيح.');
    (['meta', 'tiktok', 'google', 'snapchat'] as const).forEach((k) => {
      if (draft.tracking[k].enabled && !draft.tracking[k].id) e.push(`اكتب معرّف البكسل لمنصة ${TRACKING_NAMES[k]} أو أوقف تتبعها.`);
    });
    setErrors(e);
    if (e.length) return;
    settingsStore.update('default', draft);
    setNote('تم حفظ الإعدادات.');
    setTimeout(() => setNote(''), 2500);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[16rem_1fr] gap-3 items-start pb-8">
      {/* Inner side navigation */}
      <nav aria-label="أقسام الإعدادات" className="lg:sticky lg:top-20 bg-white rounded-surface border border-[#C5CED9] shadow-xs p-2 flex lg:flex-col gap-1 overflow-x-auto">
        {SETTINGS_TABS.map((t) => {
          const Icon = t.icon;
          const sel = t.id === active.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => navigate(`/settings/${t.id}`)}
              aria-current={sel ? 'page' : undefined}
              className={cn(
                'motion-micro shrink-0 flex items-center gap-2.5 px-3 py-2.5 rounded-control text-right cursor-pointer',
                sel ? 'bg-[#E5F5EB] text-[#007E33] lg:shadow-[inset_-3px_0_0_#00A844]' : 'text-[#17212F] hover:bg-[#F1F4F7]',
              )}
            >
              <Icon className={cn('w-4 h-4 shrink-0', sel ? 'text-[#00A844]' : 'text-[#526174]')} />
              <span className="min-w-0">
                <span className="block text-sm font-bold whitespace-nowrap">{t.label}</span>
                <span className="hidden lg:block text-[11px] text-[#68778A] mt-0.5">{t.hint}</span>
              </span>
            </button>
          );
        })}
      </nav>

      <div key={active.id} className="space-y-3 min-w-0">
        {errors.length > 0 && (
          <div role="alert" className="motion-enter rounded-container border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800 space-y-1">
            <p className="font-bold">راجع البيانات التالية قبل الحفظ:</p>
            <ul className="list-disc pr-5 space-y-0.5">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        )}

        {active.id === 'store' && <StoreSettings s={draft.store} set={(p) => setDraft((d) => ({ ...d, store: { ...d.store, ...p } }))} />}
        {active.id === 'style' && <StyleTab s={draft.style} set={(p) => setDraft((d) => ({ ...d, style: { ...d.style, ...p } }))} storeName={draft.store.name} />}
        {active.id === 'tracking' && (
          <TrackingSettings t={draft.tracking} set={(p) => setDraft((d) => ({ ...d, tracking: { ...d.tracking, ...p } }))} storeLink={draft.store.link} />
        )}
        {active.id === 'confirmation' && (
          <ConfirmationSettings c={draft.confirmation} set={(p) => setDraft((d) => ({ ...d, confirmation: { ...d.confirmation, ...p } }))} storeName={draft.store.name} />
        )}

        <div className="flex items-center justify-end gap-3">
          {note && <span className="motion-enter text-xs font-bold text-[#007E33]">{note}</span>}
          <button
            type="button"
            onClick={() => {
              setDraft(structuredClone(saved));
              setErrors([]);
            }}
            disabled={!dirty}
            className="motion-micro motion-press px-5 py-2.5 bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9] text-sm font-bold rounded-control cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            تراجع عن التغييرات
          </button>
          <button
            type="button"
            onClick={save}
            disabled={!dirty}
            className="motion-micro motion-press px-6 py-2.5 bg-[#00A844] text-white hover:bg-[#008F3A] text-sm font-bold rounded-control cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            حفظ الإعدادات
          </button>
        </div>
      </div>
    </div>
  );
};
