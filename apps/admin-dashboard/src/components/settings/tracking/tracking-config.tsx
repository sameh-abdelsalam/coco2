import type { Section } from '@/lib/section-save';
import React from 'react';
import { GoogleIcon, MetaIcon, SnapchatIcon, TikTokIcon, type BrandIcon } from '@/components/common/BrandIcons';
import { type AdPlatform, type PixelSetting, type PurchaseMoment, type StoreSettings } from '@/lib/settings-store';

export type Tracking = StoreSettings['tracking'];
/** Props every tracking card receives from the settings page. */
export interface TrackingCardProps {
  t: Tracking;
  set: (p: Partial<Tracking>) => void;
  /** The save row of this container; it saves this card's own settings only (owner, 2026-12-04). */
  section?: Section;
}

/** How an order source reads in the ads center (an unknown source shows as it is). */
const SOURCE_LABELS: Record<string, string> = { meta: 'ميتا', tiktok: 'تيك توك', google: 'جوجل', whatsapp: 'واتساب', direct: 'مباشر', snapchat: 'سناب شات' };
export const sourceLabel = (source: string) => SOURCE_LABELS[source] ?? source;

/** Name of the platform sending server-side events, shown in hints. */
export const PLATFORM_NAME = 'CoCo Orders';

export interface PlatformDef {
  key: AdPlatform;
  name: string;
  hint: string;
  icon: React.ReactNode;
  /** The official logo as a component, for the platform's own card (BrandTile). */
  logo: BrandIcon;
  /** Order `source` value whose orders count for this platform. */
  source: string;
}

/** The ad platforms a store can connect, in display order. */
export const PLATFORMS: PlatformDef[] = [
  {
    key: 'meta',
    name: 'ميتا (فيسبوك وإنستجرام)',
    hint: `يُضاف البكسل إلى المتجر تلقائيًا، ورمز الوصول (Token) يجعل الشراء يُرسل من ${PLATFORM_NAME} أيضًا، وهذا أدق ويتجاوز مانعات الإعلانات.`,
    icon: <MetaIcon className="w-5 h-5" />,
    logo: MetaIcon,
    source: 'meta',
  },
  { key: 'tiktok', name: 'تيك توك', hint: 'البكسل وواجهة الأحداث (Events API).', icon: <TikTokIcon className="w-5 h-5" />, logo: TikTokIcon, source: 'tiktok' },
  { key: 'google', name: 'جوجل', hint: 'Analytics 4 وإعلانات جوجل وTag Manager.', icon: <GoogleIcon className="w-5 h-5" />, logo: GoogleIcon, source: 'google' },
  { key: 'snapchat', name: 'سناب شات', hint: 'البكسل وواجهة التحويلات (Conversions API).', icon: <SnapchatIcon className="w-5 h-5" />, logo: SnapchatIcon, source: 'snapchat' },
];

/** A platform counts as connected when it is switched on and has a pixel or measurement ID. */
export const isConnected = (p: PixelSetting) => p.enabled && !!p.id;

/** Store events the merchant can turn off one by one. */
export const EVENT_SWITCHES: [keyof NonNullable<Tracking['events']>, string, string][] = [
  ['pageView', 'زيارة صفحة', 'كل صفحة يفتحها الزائر.'],
  ['viewContent', 'مشاهدة منتج', 'فتح صفحة منتج.'],
  ['addToCart', 'إضافة إلى السلة', 'إضافة منتج إلى السلة.'],
  ['initiateCheckout', 'بدء الطلب', 'الانتقال إلى بيانات التوصيل.'],
  ['addPaymentInfo', 'اختيار الدفع', 'الوصول إلى خطوة الدفع.'],
];

export const DEFAULT_EVENTS: NonNullable<Tracking['events']> = { pageView: true, viewContent: true, addToCart: true, initiateCheckout: true, addPaymentInfo: true };

/** Fields of the Google offline conversions setup: key, label, and whether it is a secret. */
export const GOOGLE_OFFLINE_FIELDS = [
  ['developerToken', 'رمز المطوّر (Developer Token)', true],
  ['oauthClientId', 'معرّف عميل OAuth', false],
  ['oauthClientSecret', 'سر عميل OAuth', true],
  ['refreshToken', 'رمز التحديث (Refresh Token)', true],
  ['confirmedAction', 'إجراء التحويل للطلب المؤكد', false],
  ['deliveredAction', 'إجراء التحويل للطلب المسلّم', false],
] as const;

/** When a purchase is reported to the ad platforms. */
export const PURCHASE_MOMENTS: [PurchaseMoment, string, string][] = [
  ['ordered', 'لحظة الطلب', 'الأسرع، لكنه يشمل الطلبات التي تُرفض لاحقًا.'],
  ['confirmed', 'عند تأكيد الطلب', 'يستبعد الطلبات غير المؤكدة.'],
  ['delivered', 'عند التسليم (مستحسن)', 'الأدق: تتعلم الإعلانات من المشترين الحقيقيين.'],
];

/** Problems in the tracking setup, in the order they are shown on the health card. */
export const RECENT_EVENTS_FAILURE_ISSUE = 'بعض الأحداث الأخيرة فشلت.';

export const trackingIssues = (t: Tracking, failedEvents = 0): string[] => {
  const connectedCount = PLATFORMS.filter((p) => isConnected(t[p.key])).length;
  const list: string[] = [];
  if (connectedCount === 0) list.push('لا توجد أي منصة إعلانات مربوطة.');
  PLATFORMS.forEach((p) => {
    const v = t[p.key];
    if (v.enabled && !v.id) list.push(`${p.name}: معرّف البكسل غير مكتوب.`);
    if (isConnected(v) && t.serverSide && v.serverEvents && !v.token && !v.tokenSaved)
      list.push(`${p.name}: الإرسال من المنصة مفعّل لكن ${p.key === 'google' ? 'سر واجهة القياس' : 'رمز الوصول'} غير محفوظ.`);
  });
  if (t.purchaseAt === 'ordered') list.push('يُحتسب الشراء لحظة الطلب، فتتعلم الإعلانات من طلبات قد تُرفض.');
  if (connectedCount > 0 && !t.serverSide) list.push(`الإرسال من ${PLATFORM_NAME} متوقف، فتضيع أحداث مستخدمي مانعات الإعلانات والآيفون.`);
  if (failedEvents > 0) list.push(RECENT_EVENTS_FAILURE_ISSUE);
  return list;
};
