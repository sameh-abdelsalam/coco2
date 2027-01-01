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

export const NO_PHONE = 'لا يمكن تشغيل الطريقة قبل ربط هاتف بتطبيق CoCo Pay واختيار جهات الرسائل فيه (الخطوات في صفحة CoCo Pay).';

/** The longest transfer wait: a phone silent longer than this misses transfers. */
const SILENT_MS = 60 * 60 * 1000;

/** A phone that can confirm transfers now: it reads messages, its senders are chosen, seen within the hour. */
export const phoneReady = (devices: PayDevice[], now = Date.now()) => devices.some((d) => deviceCanConfirm(d, now, SILENT_MS));

/** A channel the store can receive on: customers never see one without a number or an address. */
export const hasAccount = (a: Integration) => !!a.settings.accounts?.some((x) => x.trim());

/**
 * Whether the methods show: a phone is linked (owner, 2026-12-26: before it, everything is about
 * linking only), or a method is already on, which must stay reachable to turn off.
 */
export const showsMethods = (channels: Integration[], devices: PayDevice[]) => devices.length > 0 || channels.some((a) => a.enabled);

export interface StartStep {
  id: 'accounts' | 'phone' | 'app' | 'on' | 'trial';
  title: string;
  /** What to do, shown until the step is done. */
  how: string;
  done: boolean;
}

/** The way from installing CoCo Pay to its first confirmed transfer, measured from the store itself. */
export function startSteps(channels: Integration[], devices: PayDevice[], confirmed: boolean): StartStep[] {
  return [
    { id: 'phone', title: 'ربط هاتف المحفظة', how: 'ثبّت تطبيق CoCo Pay على هاتف أندرويد تصله رسائل التحويل، ثم اضغط «ربط هاتف» وصوّر الكود من التطبيق.', done: devices.length > 0 },
    {
      id: 'app',
      title: 'إعداد التطبيق على الهاتف',
      how: 'من التطبيق: اسمح بقراءة الرسائل، ثم اختر المحافظ والبنوك التي تصلك رسائلها.',
      done: devices.some((d) => d.sms && d.senders > 0),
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
      how: 'اطلب منتجًا من متجرك واختر التحويل، ثم حوّل المبلغ من رقم آخر واكتب آخر 4 أرقام من رقم العملية في صفحة الدفع. يتأكد الطلب تلقائيًا.',
      done: confirmed,
    },
  ];
}

/** What stops CoCo Pay confirming transfers now (empty when all is well). One working phone is enough. */
export function phoneWarnings(devices: PayDevice[], now = Date.now()): string[] {
  if (phoneReady(devices, now)) return [];
  const live = devices.filter((d) => d.senders > 0);
  if (live.length === 0) return ['لا يوجد هاتف مربوط اكتمل إعداده في تطبيق CoCo Pay، فلا تتأكد التحويلات تلقائيًا.'];
  if (live.every((d) => !d.sms)) return ['صلاحية قراءة الرسائل مغلقة على الهاتف. افتح تطبيق CoCo Pay واسمح بها.'];
  return ['لم يتصل الهاتف منذ أكثر من ساعة. افتح تطبيق CoCo Pay عليه وتأكد من اتصاله بالإنترنت.'];
}
