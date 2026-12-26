import type { Integration } from '@/lib/integrations-store';
import { deviceCanConfirm, type PayDevice } from '@/lib/api/pay-gateway-api';

/**
 * CoCo Pay is a feature, not a payment method (owner, 2026-12-26): once it is installed and a phone
 * is linked, its two methods, Vodafone Cash and InstaPay, show among the payment methods, each with
 * its own settings. The server keeps each method as its own app.
 */
export const COCO_PAY_ID = 'coco_pay';
export const TRANSFER_IDS = ['vodafone_cash', 'instapay'] as const;
export const isTransferId = (id: string) => (TRANSFER_IDS as readonly string[]).includes(id);

/** The CoCo Pay methods the store has installed. */
export const transferApps = (apps: Integration[]) => apps.filter((a) => isTransferId(a.id) && a.installed);

export const NO_PHONE = 'لا يمكن تشغيل الطريقة قبل ربط هاتف بتطبيق CoCo Pay وإكمال إعداده (الخطوات في صفحة CoCo Pay).';

/** The longest transfer wait: a phone silent longer than this misses transfers. */
const SILENT_MS = 60 * 60 * 1000;

/** A phone that can confirm transfers now: setup finished, seen within the hour, permissions open, reader running. */
export const phoneReady = (devices: PayDevice[], now = Date.now()) => devices.some((d) => deviceCanConfirm(d, now, SILENT_MS));

/** A channel the store can receive on: customers never see one without a number or an address. */
export const hasAccount = (a: Integration) => !!a.settings.accounts?.some((x) => x.trim());

/**
 * Whether the methods show: a phone is linked (owner, 2026-12-26: before it, everything is about
 * linking only), or a method is already on, which must stay reachable to turn off.
 */
export const showsMethods = (channels: Integration[], devices: PayDevice[]) => devices.some((d) => !d.revoked) || channels.some((a) => a.enabled);

export interface StartStep {
  id: 'accounts' | 'phone' | 'app' | 'on' | 'trial';
  title: string;
  /** What to do, shown until the step is done. */
  how: string;
  done: boolean;
}

/** The way from installing CoCo Pay to its first confirmed transfer, measured from the store itself. */
export function startSteps(channels: Integration[], devices: PayDevice[]): StartStep[] {
  const live = devices.filter((d) => !d.revoked);
  return [
    { id: 'phone', title: 'ربط هاتف المحفظة', how: 'ثبّت تطبيق CoCo Pay على الهاتف الذي تصله رسائل التحويل، ثم سجّل الدخول ببيانات حسابك هنا.', done: live.length > 0 },
    {
      id: 'app',
      title: 'إعداد التطبيق على الهاتف',
      how: 'من التطبيق: امنح الصلاحيات، واختر الشريحة وجهة الرسائل، ثم حدد المبلغ ورقم العملية في رسالة تحويل حقيقية.',
      done: live.some((d) => !!d.setupAt),
    },
    {
      id: 'accounts',
      title: 'كتابة رقم الاستلام',
      how: 'افتح إعدادات فودافون كاش أو انستا باي من «إدارة الدفع»، ثم اكتب رقم المحفظة أو عنوان انستا باي.',
      done: channels.some(hasAccount),
    },
    {
      id: 'on',
      title: 'تفعيل الطريقة للعملاء',
      how: 'فعّل «هذه الطريقة ظاهرة للعملاء» في الطريقة التي كتبت رقمها، ثم احفظ.',
      done: channels.some((a) => a.installed && a.enabled && hasAccount(a)),
    },
    {
      id: 'trial',
      title: 'تحويل تجريبي',
      how: 'اطلب منتجًا من متجرك واختر التحويل، ثم حوّل المبلغ من رقم آخر. يتأكد الطلب تلقائيًا عند وصول الرسالة.',
      done: live.some((d) => d.confirmed),
    },
  ];
}

/** What stops CoCo Pay confirming transfers now (empty when all is well). */
export function phoneWarnings(devices: PayDevice[], now = Date.now()): string[] {
  const live = devices.filter((d) => !d.revoked && d.setupAt);
  if (live.length === 0) return ['لا يوجد هاتف مربوط أكمل إعداد تطبيق CoCo Pay، فلا تتأكد التحويلات تلقائيًا.'];
  const out: string[] = [];
  if (!live.some((d) => d.lastSeenAt && now - new Date(d.lastSeenAt).getTime() < SILENT_MS))
    out.push('لم يتصل أي هاتف منذ أكثر من ساعة. افتح تطبيق CoCo Pay على الهاتف وتأكد من اتصاله بالإنترنت.');
  if (live.every((d) => Object.values(d.health?.permissions ?? {}).includes(false))) out.push('صلاحية مغلقة على أحد الهواتف. افتح التطبيق واسمح بها من خطوات الإعداد.');
  if (live.every((d) => d.health?.serviceRunning === false)) out.push('قراءة الرسائل متوقفة على أحد الهواتف. افتح التطبيق لتعمل من جديد.');
  return out;
}
