import type { Integration } from '@/lib/integrations-store';
import { deviceCanConfirm, setupProblem, type PayDevice } from '@/lib/api/pay-gateway-api';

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

/** The longest transfer wait: a phone silent longer than this misses transfers. */
const SILENT_MS = 60 * 60 * 1000;

/**
 * Why no phone can confirm transfers now, or undefined when one can: it reads messages, its senders are
 * chosen, seen within the hour. It names the step that is missing, never «link a phone» to a store that did.
 */
export function phoneBlock(devices: PayDevice[], now = Date.now()): string | undefined {
  if (devices.some((d) => deviceCanConfirm(d, now, SILENT_MS))) return undefined;
  if (devices.length === 0) return 'لم يُربط هاتف بعد. اربط هاتفًا من صفحة CoCo Pay لتتأكد التحويلات تلقائيًا.';
  // A phone that was set up is the one that should confirm: a second one left half set up never hides its silence.
  if (devices.some((d) => !setupProblem(d))) return 'لم يتصل الهاتف منذ أكثر من ساعة. افتح تطبيق CoCo Pay عليه وتأكد من اتصاله بالإنترنت.';
  return setupProblem(devices.find((d) => d.sms || d.senders > 0) ?? devices[0]); // the nearest to ready
}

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
    { id: 'phone', title: 'ربط هاتف المحفظة', how: 'ثبّت تطبيق CoCo Pay على هاتف أندرويد تصله رسائل التحويل، ثم اضغط «ربط هاتف» وامسح الكود من التطبيق.', done: devices.length > 0 },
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
      how: 'اطلب منتجًا من متجرك واختر التحويل، ثم حوّل المبلغ من رقم آخر واكتب آخر 4 أرقام من الرقم الذي حوّلت منه أو من رقم العملية في صفحة الدفع. يتأكد الطلب تلقائيًا.',
      done: confirmed,
    },
  ];
}
