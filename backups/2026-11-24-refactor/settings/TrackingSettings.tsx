import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, ChevronDown, Copy, Download, Link2, Smartphone, XCircle } from 'lucide-react';
import { SiGoogle, SiMeta, SiSnapchat, SiTiktok } from 'react-icons/si';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { MoneyInput } from '@/components/shipping/ShippingPolicies';
import { exportToCsv } from '@/components/data-table';
import { useCollection } from '@/lib/collection';
import { ordersStore } from '@/lib/orders-store';
import { customersStore, deliveryRateOf, type Customer } from '@/lib/customers-store';
import { RECENT_TRACKING_EVENTS, type AdPlatform, type PixelSetting, type PurchaseMoment, type StoreSettings } from '@/lib/settings-store';

type Tracking = StoreSettings['tracking'];

const PLATFORM_NAME = 'كوكو أوردرز';
const money = (n: number) => `${Math.round(n).toLocaleString('en-US')} ج.م`;
const inputCls =
  'motion-micro h-10 w-full px-3 rounded-control border border-[#C5CED9] bg-white text-sm text-[#17212F] placeholder:text-[#68778A] focus:outline-none focus:border-[#00A844] focus:ring-1 focus:ring-[#00A844]';
const ltr = cn(inputCls, 'text-right font-mono');

const PLATFORMS: { key: AdPlatform; name: string; hint: string; icon: React.ReactNode; source: string }[] = [
  {
    key: 'meta',
    name: 'ميتا (فيسبوك وإنستجرام)',
    hint: `يُضاف البكسل إلى المتجر تلقائيًا، ورمز الوصول (Token) يجعل الشراء يُرسل من ${PLATFORM_NAME} أيضًا، وهذا أدق ويتجاوز مانعات الإعلانات.`,
    icon: <SiMeta className="w-5 h-5 text-[#0866FF]" />,
    source: 'meta',
  },
  { key: 'tiktok', name: 'تيك توك', hint: 'البكسل وواجهة الأحداث (Events API).', icon: <SiTiktok className="w-5 h-5 text-[#17212F]" />, source: 'tiktok' },
  { key: 'google', name: 'جوجل', hint: 'Analytics 4 وإعلانات جوجل وTag Manager.', icon: <SiGoogle className="w-5 h-5 text-[#4285F4]" />, source: 'google' },
  { key: 'snapchat', name: 'سناب شات', hint: 'البكسل وواجهة التحويلات (Conversions API).', icon: <SiSnapchat className="w-5 h-5 text-[#FFCC00]" />, source: 'snapchat' },
];

const isConnected = (p: PixelSetting) => p.enabled && !!p.id;

const Card: React.FC<{ title: string; hint?: string; children: React.ReactNode; aside?: React.ReactNode }> = ({ title, hint, children, aside }) => (
  <section className="motion-enter bg-white rounded-surface border border-[#C5CED9] shadow-xs p-4 sm:p-5 space-y-4">
    <header className="flex items-start justify-between gap-3 pb-2 border-b border-[#00A844]/30">
      <div>
        <h2 className="text-sm sm:text-base font-bold text-[#17212F]">{title}</h2>
        {hint && <p className="text-xs text-[#526174] mt-0.5 leading-relaxed">{hint}</p>}
      </div>
      {aside}
    </header>
    {children}
  </section>
);

const Pill: React.FC<{ ok: boolean; okText: string; badText: string }> = ({ ok, okText, badText }) => (
  <span className={cn('shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-badge text-[11px] font-bold', ok ? 'bg-[#E5F5EB] text-[#007E33]' : 'bg-[#F1F4F7] text-[#526174]')}>
    {ok ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
    {ok ? okText : badText}
  </span>
);

const Field: React.FC<{ label: string; hint?: string; children: React.ReactNode; className?: string }> = ({ label, hint, children, className }) => (
  <label className={cn('flex flex-col gap-1.5', className)}>
    <span className="text-xs font-bold text-[#526174]">{label}</span>
    {children}
    {hint && <span className="text-[11px] text-[#68778A]">{hint}</span>}
  </label>
);

const CopyBox: React.FC<{ value: string; label: string }> = ({ value, label }) => {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex gap-2">
      <input readOnly value={value} aria-label={label} dir="ltr" className={cn(ltr, 'bg-[#F7F9FB] text-xs')} onFocus={(e) => e.target.select()} />
      <button
        type="button"
        onClick={() => {
          navigator.clipboard?.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
        className="motion-micro motion-press shrink-0 inline-flex items-center gap-1.5 px-3 rounded-control border border-[#C5CED9] bg-white text-xs font-bold text-[#17212F] hover:bg-[#F1F4F7] cursor-pointer"
      >
        {copied ? <Check className="w-3.5 h-3.5 text-[#00A844]" /> : <Copy className="w-3.5 h-3.5" />}
        {copied ? 'تم النسخ' : 'نسخ'}
      </button>
    </div>
  );
};

/** The ad tracking settings tab. */
export const TrackingSettings: React.FC<{ t: Tracking; set: (p: Partial<Tracking>) => void; storeLink: string }> = ({ t, set, storeLink }) => {
  const [orders] = useCollection(ordersStore);
  const [customers] = useCollection(customersStore);
  const [openPlatform, setOpenPlatform] = useState<AdPlatform | null>(null);
  const [openEvent, setOpenEvent] = useState<string | null>(null);
  const setPixel = (k: AdPlatform, p: Partial<PixelSetting>) => set({ [k]: { ...t[k], ...p } } as Partial<Tracking>);

  // Campaign link builder
  const [utmSource, setUtmSource] = useState('facebook');
  const [utmMedium, setUtmMedium] = useState('paid_social');
  const [campaign, setCampaign] = useState('');
  const campaignSlug = campaign.trim().toLowerCase().replace(/[^a-z0-9؀-ۿ]+/g, '_').replace(/^_|_$/g, '');
  const campaignLink = `https://${storeLink || 'store.com'}/?utm_source=${utmSource}&utm_medium=${utmMedium}&utm_campaign=${encodeURIComponent(campaignSlug || 'campaign')}`;

  const connected = PLATFORMS.filter((p) => isConnected(t[p.key]));

  // Health checks
  const issues = useMemo(() => {
    const list: string[] = [];
    if (connected.length === 0) list.push('لا توجد أي منصة إعلانات مربوطة.');
    PLATFORMS.forEach((p) => {
      const v = t[p.key];
      if (v.enabled && !v.id) list.push(`${p.name}: معرّف البكسل غير مكتوب.`);
      if (isConnected(v) && t.serverSide && p.key !== 'google' && !v.token) list.push(`${p.name}: الإرسال من المنصة مفعّل لكن رمز الوصول غير مكتوب.`);
    });
    if (t.purchaseAt === 'ordered') list.push('يُحتسب الشراء لحظة الطلب، فتتعلم الإعلانات من طلبات قد تُرفض.');
    if (connected.length > 0 && !t.serverSide) list.push(`الإرسال من ${PLATFORM_NAME} متوقف، فتضيع أحداث مستخدمي مانعات الإعلانات والآيفون.`);
    if (RECENT_TRACKING_EVENTS.some((e) => !e.ok)) list.push('بعض الأحداث الأخيرة فشلت. راجع تفاصيل الخطأ في آخر قسم.');
    return list;
  }, [t, connected.length]);

  // Ad returns, counted on delivered orders only
  const delivered = orders.filter((o) => o.deliveryStatusLabel === 'تم التوصيل');
  const bySource = (src: string) => delivered.filter((o) => o.source === src);

  // Orders by source (all orders)
  const sourceRows = useMemo(() => {
    const labels: Record<string, string> = { meta: 'ميتا', tiktok: 'تيك توك', google: 'جوجل', whatsapp: 'واتساب', direct: 'مباشر', snapchat: 'سناب شات' };
    const map = new Map<string, { count: number; value: number }>();
    orders.forEach((o) => {
      const r = map.get(o.source) ?? { count: 0, value: 0 };
      map.set(o.source, { count: r.count + 1, value: r.value + o.total });
    });
    return [...map.entries()].map(([k, v]) => ({ key: k, label: labels[k] ?? k, ...v })).sort((a, b) => b.count - a.count);
  }, [orders]);
  const maxCount = Math.max(1, ...sourceRows.map((r) => r.count));

  // Audiences
  const audienceCsv = (list: Customer[], name: string) =>
    exportToCsv(list, [
      { header: 'phone', value: (c) => c.phone.replace(/\D/g, '').replace(/^0/, '20') },
      { header: 'fn', value: (c) => c.name.split(' ')[0] ?? '' },
      { header: 'ct', value: (c) => c.governorate },
      { header: 'country', value: () => 'EG' },
    ], name);
  const refusers = customers.filter((c) => c.refusedOrders > 0 && deliveryRateOf(c) < 75);
  const receivers = customers.filter((c) => c.deliveredOrders > 0 && deliveryRateOf(c) >= 90);

  const feedBase = `https://${storeLink || 'store.com'}/feeds`;

  return (
    <div className="space-y-3">
      {/* 1. Platforms */}
      <Card title="ربط منصات الإعلانات" hint="اربط كل منصة تعلن عليها لتصلها أحداث الزيارة والإضافة إلى السلة والشراء.">
        <div className="space-y-2">
          {PLATFORMS.map((p) => {
            const v = t[p.key];
            const open = openPlatform === p.key;
            return (
              <div key={p.key} className={cn('rounded-container border', open ? 'border-[#00A844]/40 bg-[#F3FAF6]' : 'border-[#E1E7EE] bg-[#F7F9FB]')}>
                <button type="button" onClick={() => setOpenPlatform(open ? null : p.key)} aria-expanded={open} className="w-full flex items-center gap-3 p-3 text-right cursor-pointer">
                  <span className="w-10 h-10 rounded-icon bg-white border border-[#C5CED9] flex items-center justify-center shrink-0">{p.icon}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-bold text-[#17212F]">{p.name}</span>
                    <span className="block text-[11px] text-[#68778A] mt-0.5 leading-relaxed">{p.hint}</span>
                  </span>
                  <Pill ok={isConnected(v)} okText="مربوط" badText="غير مربوط" />
                  <ChevronDown className={cn('w-4 h-4 text-[#526174] shrink-0 transition-transform duration-200', open && 'rotate-180 text-[#00A844]')} />
                </button>
                {open && (
                  <div className="motion-enter px-3 pb-3 space-y-3">
                    <Switch checked={v.enabled} onChange={(on) => setPixel(p.key, { enabled: on })} label="تفعيل التتبع لهذه المنصة" className="p-2.5 rounded-container bg-white border border-[#E1E7EE]" />
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <Field label={p.key === 'google' ? 'معرّف القياس في Analytics 4' : 'معرّف البكسل (Pixel ID)'}>
                        <input value={v.id} onChange={(e) => setPixel(p.key, { id: e.target.value.trim() })} dir="ltr" placeholder={p.key === 'google' ? 'G-XXXXXXXXXX' : '123456789012345'} className={ltr} />
                      </Field>
                      {p.key === 'google' ? (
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
                  </div>
                )}
              </div>
            );
          })}

          {/* Google offline conversions */}
          <div className={cn('rounded-container border', openPlatform === ('googleOffline' as AdPlatform) ? 'border-[#00A844]/40 bg-[#F3FAF6]' : 'border-[#E1E7EE] bg-[#F7F9FB]')}>
            <button
              type="button"
              onClick={() => setOpenPlatform(openPlatform === ('googleOffline' as AdPlatform) ? null : ('googleOffline' as AdPlatform))}
              className="w-full flex items-center gap-3 p-3 text-right cursor-pointer"
            >
              <span className="w-10 h-10 rounded-icon bg-white border border-[#C5CED9] flex items-center justify-center shrink-0">
                <SiGoogle className="w-5 h-5 text-[#34A853]" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-bold text-[#17212F]">جوجل: التحويلات غير المتصلة (اختياري)</span>
                <span className="block text-[11px] text-[#68778A] mt-0.5 leading-relaxed">
                  لتتحسّن إعلانات جوجل على الطلبات المؤكدة والمسلّمة باستخدام gclid. تحتاج رمز مطوّر (Developer Token) من جوجل، وعميل OAuth ورمز تحديث (Refresh Token) من حسابك، وإجراء تحويل لكل نوع.
                </span>
              </span>
              <Pill ok={t.googleOffline.enabled && !!t.googleOffline.developerToken && !!t.googleOffline.refreshToken} okText="مربوط" badText="غير مربوط" />
            </button>
            {openPlatform === ('googleOffline' as AdPlatform) && (
              <div className="motion-enter px-3 pb-3 space-y-3">
                <Switch checked={t.googleOffline.enabled} onChange={(on) => set({ googleOffline: { ...t.googleOffline, enabled: on } })} label="تفعيل التحويلات غير المتصلة" className="p-2.5 rounded-container bg-white border border-[#E1E7EE]" />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(
                    [
                      ['developerToken', 'رمز المطوّر (Developer Token)', true],
                      ['oauthClientId', 'معرّف عميل OAuth', false],
                      ['oauthClientSecret', 'سر عميل OAuth', true],
                      ['refreshToken', 'رمز التحديث (Refresh Token)', true],
                      ['confirmedAction', 'إجراء التحويل للطلب المؤكد', false],
                      ['deliveredAction', 'إجراء التحويل للطلب المسلّم', false],
                    ] as const
                  ).map(([k, label, secret]) => (
                    <Field key={k} label={label}>
                      <input
                        type={secret ? 'password' : 'text'}
                        autoComplete="off"
                        value={t.googleOffline[k]}
                        onChange={(e) => set({ googleOffline: { ...t.googleOffline, [k]: e.target.value.trim() } })}
                        dir="ltr"
                        className={ltr}
                      />
                    </Field>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* 2. Purchase moment and server-side sending */}
      <Card title="متى يُحتسب الشراء؟" hint="في الدفع عند الاستلام تُرفض بعض الطلبات. إذا احتُسب الشراء لحظة الطلب فستتعلم الإعلانات جلب أشخاص يطلبون ثم يرفضون.">
        <div role="radiogroup" aria-label="متى يُحتسب الشراء" className="grid grid-cols-1 md:grid-cols-3 gap-2">
          {(
            [
              ['ordered', 'لحظة الطلب', 'الأسرع، لكنه يشمل الطلبات التي تُرفض لاحقًا.'],
              ['confirmed', 'عند تأكيد الطلب', 'يستبعد الطلبات غير المؤكدة.'],
              ['delivered', 'عند التسليم (مستحسن)', 'الأدق: تتعلم الإعلانات من المشترين الحقيقيين.'],
            ] as [PurchaseMoment, string, string][]
          ).map(([id, label, hint]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={t.purchaseAt === id}
              onClick={() => set({ purchaseAt: id })}
              className={cn('motion-micro text-right p-3 rounded-container border cursor-pointer', t.purchaseAt === id ? 'bg-[#E5F5EB] border-[#00A844]' : 'bg-white border-[#C5CED9] hover:bg-[#F7F9FB]')}
            >
              <span className={cn('block text-sm font-bold', t.purchaseAt === id ? 'text-[#007E33]' : 'text-[#17212F]')}>{label}</span>
              <span className="block text-xs text-[#526174] mt-1">{hint}</span>
            </button>
          ))}
        </div>
        <Switch
          checked={t.serverSide}
          onChange={(on) => set({ serverSide: on })}
          label={`الإرسال من المنصة (${PLATFORM_NAME})`}
          description={t.serverSide ? 'مفعّل: يُرسل الشراء من الخادم أيضًا، فلا يضيع مع مانعات الإعلانات.' : 'متوقف: يُرسل الشراء من متصفح العميل فقط.'}
          className="p-3 rounded-container bg-[#F7F9FB] border border-[#E1E7EE]"
        />
      </Card>

      {/* 3. Health */}
      <Card title="صحة التتبع" aside={<Pill ok={issues.length === 0} okText="التتبع سليم" badText={`${issues.length} مشكلة`} />}>
        {issues.length === 0 ? (
          <p className="text-xs text-[#007E33] font-bold">كل شيء يعمل كما ينبغي.</p>
        ) : (
          <>
            <p className="text-xs font-bold text-amber-800">هناك مشكلة في التتبع تحتاج إلى إجراء:</p>
            <ul className="space-y-1.5">
              {issues.map((i) => (
                <li key={i} className="flex items-start gap-2 text-xs text-[#17212F]">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  {i}
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      {/* 4. Ad returns */}
      <Card title="كم تجلب إعلاناتك؟" hint="يُحسب على الطلبات المسلّمة فعلًا، لا على الطلبات المطلوبة. سجّل ما أنفقته على كل منصة لترى تكلفة الطلب المسلّم والعائد على الإعلان.">
        <div className="rounded-container border border-[#C5CED9] overflow-hidden">
          <div className="grid grid-cols-[1.2fr_1fr_0.8fr_1fr_1fr_0.8fr] gap-2 px-3 py-2 bg-[#F1F4F7] text-[11px] font-bold text-[#526174] text-center border-b border-[#AAB6C5]">
            <span>المنصة</span>
            <span>الإنفاق هذا الشهر</span>
            <span>المسلّم</span>
            <span>قيمة المسلّم</span>
            <span>تكلفة الطلب المسلّم</span>
            <span>العائد</span>
          </div>
          {PLATFORMS.map((p) => {
            const list = bySource(p.source);
            const value = list.reduce((s, o) => s + o.total, 0);
            const spend = t.spend[p.key];
            return (
              <div key={p.key} className="grid grid-cols-[1.2fr_1fr_0.8fr_1fr_1fr_0.8fr] gap-2 px-3 py-2 items-center text-xs text-center border-b border-[#E1E7EE] last:border-b-0">
                <span className="flex items-center justify-center gap-1.5 font-bold text-[#17212F]">
                  {p.icon}
                  <span className="hidden md:inline">{p.name.split(' ')[0]}</span>
                </span>
                <MoneyInput value={spend} onChange={(v) => set({ spend: { ...t.spend, [p.key]: v } })} label={`إنفاق ${p.name}`} />
                <span className="font-bold">{list.length}</span>
                <span className="font-bold">{money(value)}</span>
                <span className="font-bold">{spend && list.length ? money(spend / list.length) : '-'}</span>
                <span className={cn('font-bold', spend && value / spend >= 1 ? 'text-[#007E33]' : 'text-rose-600')}>{spend ? `${(value / spend).toFixed(1)}x` : '-'}</span>
              </div>
            );
          })}
        </div>
      </Card>

      {/* 5. Audiences */}
      <Card title="جماهير جاهزة للإعلانات" hint="نزّل القائمة وارفعها في ميتا كجمهور مخصص (Custom Audience). أقوى استخدام: استبعاد من يرفضون، وجمهور مشابه لمن يستلمون.">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          {[
            { name: 'من يستلمون طلباتهم', hint: 'نسبة استلام 90% فأكثر. استخدمه كجمهور مشابه.', list: receivers, file: 'audience-receivers' },
            { name: 'من يرفضون الاستلام', hint: 'نسبة استلام أقل من 75%. استبعده من إعلاناتك.', list: refusers, file: 'audience-refusers' },
            { name: 'كل العملاء', hint: 'كل من طلب من متجرك.', list: customers, file: 'audience-all' },
          ].map((a) => (
            <div key={a.name} className="rounded-container border border-[#E1E7EE] bg-[#F7F9FB] p-3 space-y-2">
              <span className="block text-sm font-bold text-[#17212F] pb-1.5 border-b border-[#00A844]/30">{a.name}</span>
              <span className="block text-[11px] text-[#68778A]">{a.hint}</span>
              <button
                type="button"
                onClick={() => audienceCsv(a.list, `${a.file}-${new Date().toISOString().slice(0, 10)}`)}
                disabled={a.list.length === 0}
                className="motion-micro motion-press w-full inline-flex items-center justify-center gap-1.5 h-9 rounded-control border border-[#00A844] text-[#007E33] bg-white hover:bg-[#E5F5EB] text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Download className="w-3.5 h-3.5" />
                تنزيل ({a.list.length} عميل)
              </button>
            </div>
          ))}
        </div>
      </Card>

      {/* 6. Orders by source */}
      <Card title="من أين جاءت الطلبات؟" hint="طلبات المتجر حسب مصدر العميل (UTM أو الموقع الذي جاء منه، أو مباشر).">
        <div className="space-y-2">
          {sourceRows.map((r) => (
            <div key={r.key} className="grid grid-cols-[6rem_1fr_6rem] gap-3 items-center text-xs">
              <span className="font-bold text-[#17212F]">{r.label}</span>
              <div className="h-2.5 rounded-full bg-[#F1F4F7] overflow-hidden">
                <div className="h-full w-full bg-[#00A844] origin-right" style={{ transform: `scaleX(${r.count / maxCount})` }} />
              </div>
              <span className="text-[#526174] text-left" dir="ltr">
                {r.count} · {money(r.value)}
              </span>
            </div>
          ))}
        </div>
      </Card>

      {/* 7. Campaign link builder */}
      <Card title="مولّد روابط الحملات" hint="اختر المصدر ونوع الإعلان واسم الحملة، وانسخ الرابط لتضعه في الإعلان. تظهر الطلبات القادمة منه في تقرير المصادر باسم الحملة.">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Field label="المصدر">
            <select value={utmSource} onChange={(e) => setUtmSource(e.target.value)} className={cn(inputCls, 'cursor-pointer')}>
              <option value="facebook">فيسبوك</option>
              <option value="instagram">إنستجرام</option>
              <option value="tiktok">تيك توك</option>
              <option value="google">جوجل</option>
              <option value="snapchat">سناب شات</option>
              <option value="whatsapp">واتساب</option>
            </select>
          </Field>
          <Field label="نوع الإعلان">
            <select value={utmMedium} onChange={(e) => setUtmMedium(e.target.value)} className={cn(inputCls, 'cursor-pointer')}>
              <option value="paid_social">إعلان ممول على السوشيال</option>
              <option value="cpc">إعلان بحث (بالنقرة)</option>
              <option value="influencer">مؤثر</option>
              <option value="organic">منشور غير ممول</option>
              <option value="message">رسالة</option>
            </select>
          </Field>
          <Field label="اسم الحملة">
            <input value={campaign} onChange={(e) => setCampaign(e.target.value)} placeholder="summer_sale" className={inputCls} />
          </Field>
        </div>
        <div className="flex items-center gap-2 text-xs text-[#526174]">
          <Link2 className="w-4 h-4 text-[#00A844]" />
          الرابط الجاهز:
        </div>
        <CopyBox value={campaignLink} label="رابط الحملة" />
      </Card>

      {/* 8. iPhone readiness */}
      <Card
        title="جاهزية الآيفون"
        hint="بدون هاتين الخطوتين تُفلتر أحداث من يدخلون من الآيفون أو تنقص، فتتعلم الإعلانات على بيانات ناقصة."
        aside={<Pill ok={t.domainVerified && t.eventsPrioritized} okText="جاهز" badText="غير جاهز" />}
      >
        <div className="space-y-2">
          <Switch
            checked={t.domainVerified}
            onChange={(on) => set({ domainVerified: on })}
            label="1. توثيق النطاق في ميتا"
            description={`من مدير الأعمال: الإعدادات ثم أمان العلامة التجارية ثم النطاقات، وأضف ${storeLink || 'رابط متجرك'}. فعّله هنا بعد التوثيق.`}
            className="p-3 rounded-container bg-[#F7F9FB] border border-[#E1E7EE]"
          />
          <Switch
            checked={t.eventsPrioritized}
            onChange={(on) => set({ eventsPrioritized: on })}
            label="2. ترتيب الأحداث حسب الأولوية"
            description="من مدير الأحداث: قياس الأحداث المجمّع، واجعل الشراء أول حدث. فعّله هنا بعد الضبط."
            className="p-3 rounded-container bg-[#F7F9FB] border border-[#E1E7EE]"
          />
        </div>
        <p className="flex items-center gap-1.5 text-[11px] text-[#68778A]">
          <Smartphone className="w-3.5 h-3.5" />
          الخطوتان تتمّان في حسابك على ميتا، وهذه المفاتيح للتذكير ومتابعة الجاهزية فقط.
        </p>
      </Card>

      {/* 9. Product feed */}
      <Card title="كتالوج المنتجات للإعلانات الديناميكية" hint="رابط ثابت بكل منتجات متجرك بسعرها وتوفرها، ويتحدّث تلقائيًا. تقرؤه ميتا وتيك توك وجوجل ميرشانت كجدول مجدول.">
        <div className="space-y-2">
          {[
            ['ميتا وتيك توك (CSV)', `${feedBase}/products.csv`],
            ['جوجل ميرشانت (XML)', `${feedBase}/google.xml`],
          ].map(([label, url]) => (
            <Field key={label} label={label}>
              <CopyBox value={url} label={label} />
            </Field>
          ))}
        </div>
      </Card>

      {/* 10. Recent events */}
      <Card title={`آخر الأحداث المرسلة من المنصة (${PLATFORM_NAME})`} hint="للتأكد من أن الربط يعمل. إذا وجدت «فشل» فافتح تفاصيل الخطأ.">
        <div className="rounded-container border border-[#C5CED9] overflow-hidden divide-y divide-[#E1E7EE]">
          {RECENT_TRACKING_EVENTS.map((e) => {
            const p = PLATFORMS.find((x) => x.key === e.platform)!;
            const open = openEvent === e.id;
            return (
              <div key={e.id} className={cn(open && 'bg-rose-50/60')}>
                <div className="grid grid-cols-[2rem_1fr_1fr_1fr_auto] gap-3 items-center px-3 py-2 text-xs">
                  <span>{p.icon}</span>
                  <span className="font-bold font-mono text-[#17212F]" dir="ltr">
                    {e.event}
                  </span>
                  <span className="font-mono text-[#526174]">{e.orderNumber ?? '-'}</span>
                  <span className="text-[#526174]">{new Date(e.at).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>
                  {e.ok ? (
                    <span className="inline-flex items-center gap-1 font-bold text-[#007E33]">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      نجح
                    </span>
                  ) : (
                    <button type="button" onClick={() => setOpenEvent(open ? null : e.id)} aria-expanded={open} className="inline-flex items-center gap-1 font-bold text-rose-600 cursor-pointer">
                      <XCircle className="w-3.5 h-3.5" />
                      فشل
                      <ChevronDown className={cn('w-3.5 h-3.5 transition-transform duration-200', open && 'rotate-180')} />
                    </button>
                  )}
                </div>
                {open && e.error && (
                  <p className="motion-enter px-3 pb-2.5 text-xs text-rose-800">
                    <span className="font-bold">تفاصيل الخطأ: </span>
                    {e.error}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
};
