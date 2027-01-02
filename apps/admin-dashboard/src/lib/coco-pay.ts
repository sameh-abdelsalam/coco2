import type { Integration } from '@/lib/integrations-store';
import { deviceCanConfirm, setupProblem, type PayDevice } from '@/lib/api/pay-gateway-api';

/** The one app every transfer goes through (owner, 2027-01-02): CoCo Pay, with the merchant's own ways to transfer. */
export const COCO_PAY_ID = 'coco_pay';

/** The longest transfer wait: a phone silent longer than this misses transfers. */
const SILENT_MS = 60 * 60 * 1000;

/**
 * Why no phone can confirm transfers now, or undefined when one can: it reads messages, its senders are
 * chosen, seen within the hour. It names the step that is missing, never «link a phone» to a store that did.
 */
export function phoneBlock(devices: PayDevice[], now = Date.now()): string | undefined {
  if (devices.some((d) => deviceCanConfirm(d, now, SILENT_MS))) return undefined;
  if (devices.length === 0) return 'لم يُربط هاتف بعد. اربط هاتفًا من صفحة كوكو باي لتتأكد التحويلات تلقائيًا.';
  // A phone that was set up is the one that should confirm: a second one left half set up never hides its silence.
  if (devices.some((d) => !setupProblem(d))) return 'لم يتصل الهاتف منذ أكثر من ساعة. افتح تطبيق كوكو باي عليه وتأكد من اتصاله بالإنترنت.';
  return setupProblem(devices.find((d) => d.sms || d.senders > 0) ?? devices[0]); // the nearest to ready
}

/** Where the customer may transfer to now (`IntegrationSettings.ShownAccounts` on the server). */
export const shownAccounts = ({ accounts = [], hiddenAccounts = [] }: Integration['settings']) => accounts.filter((a) => a.trim() && !hiddenAccounts.includes(a));

export interface StartStep {
  id: 'install' | 'phone' | 'app' | 'accounts' | 'trial';
  title: string;
  /** What to do, shown until the step is done. */
  how: string;
  done: boolean;
}

/** The way from installing CoCo Pay to its first confirmed transfer, measured from the store itself. */
export const startSteps = (app: Integration, devices: PayDevice[], confirmed: boolean): StartStep[] => [
  { id: 'install', title: 'التركيب في المتجر', how: 'زر واحد من هنا، ولا يظهر شيء للعملاء قبل ربط الهاتف.', done: app.installed },
  {
    id: 'phone',
    title: 'ربط هاتف المحفظة',
    how: 'ثبّت التطبيق على هاتف أندرويد تصله رسائل التحويل، ثم اضغط «ربط هاتف» وامسح الكود من التطبيق.',
    done: devices.length > 0,
  },
  {
    id: 'app',
    title: 'إعداد التطبيق على الهاتف',
    how: 'من التطبيق: اسمح بقراءة الرسائل، ثم اختر المحافظ والبنوك التي تصلك رسائلها.',
    done: devices.some((d) => d.sms && d.senders > 0),
  },
  {
    id: 'accounts',
    title: 'كتابة طريقة تحويل وإظهارها',
    how: 'من صفحة «طرق التحويل»: اكتب الرقم أو المعرّف أو الرابط، ثم شغّل «إظهار الدفع بالتحويل للعملاء».',
    done: app.installed && app.enabled && shownAccounts(app.settings).length > 0,
  },
  {
    id: 'trial',
    title: 'تحويل تجريبي',
    how: 'اطلب منتجًا من متجرك واختر التحويل، ثم حوّل المبلغ من رقم آخر واكتب آخر 4 أرقام في صفحة الدفع. يتأكد الطلب تلقائيًا.',
    done: confirmed,
  },
];
