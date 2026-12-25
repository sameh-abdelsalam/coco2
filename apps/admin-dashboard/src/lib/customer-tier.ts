/**
 * The customer's delivery rating and tier (owner, 2026-11-29). The rules are decided only on the
 * server, in the SQL function customer_rating (migration 0034), and arrive with every customer
 * (`rating`) and order (`customerTier`). This file only names, colors and explains them, so the
 * dashboard never computes a tier itself.
 */

import { countWords } from '@/lib/count-words';
import { useCollection } from '@/lib/collection';
import { settingsStore, type CallRule } from '@/lib/settings-store';

export type CustomerTier = 'new' | 'trusted' | 'good' | 'risky' | 'critical' | 'blocked';

/** A customer's record over the counted orders (the newest 10 finished orders of the last 12 months by default). */
export interface CustomerRating {
  /** Received orders, returned and exchanged ones included (the customer received them). */
  delivered: number;
  refused: number;
  returned: number;
  refused30d: number;
  /** Percent of received orders; null for a new customer (never shown as 0% or 100%). */
  rate: number | null;
  /** Returned orders out of received ones, for display only (it never lowers the rate). */
  returnRate: number;
  tier: CustomerTier;
}

export const TIER_LABELS: Record<CustomerTier, string> = {
  new: 'عميل جديد',
  trusted: 'موثوق',
  good: 'جيد',
  risky: 'خطر',
  critical: 'خطر جدًا',
  blocked: 'محظور',
};

/** What each tier needs before shipping (the label of the order's next step). */
export const TIER_ACTIONS: Record<CustomerTier, string> = {
  new: 'تأكيد واتساب إجباري',
  trusted: 'تأكيد تلقائي',
  good: 'تأكيد واتساب',
  risky: 'تأكيد واتساب + مكالمة',
  critical: 'مكالمة + دفع جزئي قبل الشحن',
  blocked: 'الرقم محظور',
};

/** The same in one full sentence for the order page. */
export const TIER_ADVICE: Record<CustomerTier, string> = {
  new: 'يلزم تأكيد الطلب عبر واتساب قبل الشحن، ولا يُؤكد تلقائيًا لأنه أول طلب لهذا العميل.',
  trusted: 'يُؤكد الطلب تلقائيًا لأن العميل يستلم طلباته، إلا إذا كان إجمالي الطلب غير طبيعي فيلزم الاتصال به.',
  good: 'يكفي تأكيد الطلب عبر واتساب قبل الشحن لأن نسبة استلامه جيدة.',
  risky: 'يلزم تأكيد واتساب ثم مكالمة هاتفية قبل الشحن لأن العميل رفض طلبًا أو أكثر.',
  critical: 'يلزم الاتصال بالعميل وتسجيل الدفع الجزئي قبل تجهيز الطلب لأنه يرفض أغلب طلباته أو رفض أكثر من طلب مؤخرًا.',
  blocked: 'لا يقبل المتجر طلبات جديدة من هذا الرقم لأنه محظور.',
};

/**
 * What the store's rule for risky customers changes (owner 2026-12-17: «رسالة واتساب ثم مكالمة»
 * by default, «مكالمة فقط» or «رسالة واتساب فقط», settings > تأكيد الطلبات); same as tierAction in
 * the server's orders package.
 */
const RULE_TEXTS: Partial<Record<CallRule, Partial<Record<CustomerTier, { action: string; advice: string }>>>> = {
  whatsapp: {
    risky: { action: 'تأكيد واتساب', advice: 'يكفي تأكيد واتساب قبل الشحن، كما اختار المتجر في إعدادات التأكيد، رغم أن العميل رفض طلبًا أو أكثر.' },
    critical: {
      action: 'تأكيد واتساب + دفع جزئي قبل الشحن',
      advice: 'يكفي تأكيد واتساب، كما اختار المتجر في إعدادات التأكيد، مع تسجيل الدفع الجزئي قبل تجهيز الطلب لأن العميل يرفض أغلب طلباته.',
    },
  },
  call: {
    risky: { action: 'مكالمة', advice: 'يلزم الاتصال بالعميل قبل الشحن لأنه رفض طلبًا أو أكثر، ولا تُرسل له رسالة تأكيد، كما اختار المتجر في إعدادات التأكيد.' },
  },
};

/** The tier's need and advice by the store's saved rule for risky customers. */
export function useTierTexts() {
  const [settings] = useCollection(settingsStore);
  const rule = settings[0]?.confirmation.riskyCustomers ?? 'whatsapp_call';
  const own = (tier: CustomerTier) => RULE_TEXTS[rule]?.[tier];
  return {
    action: (tier: CustomerTier = 'new') => own(tier)?.action ?? TIER_ACTIONS[tier] ?? TIER_ACTIONS.new,
    advice: (tier: CustomerTier = 'new') => own(tier)?.advice ?? TIER_ADVICE[tier] ?? TIER_ADVICE.new,
  };
}

/** Tier text colors, never a background or frame (owner, 2026-12-02). */
export const TIER_TONES: Record<CustomerTier, string> = {
  new: 'text-sky-800',
  trusted: 'text-[var(--c-brand)]',
  good: 'text-[var(--c-brand)]',
  risky: 'text-amber-800',
  critical: 'text-rose-700',
  blocked: 'text-rose-800',
};

/** "استلم 8 من 10 • 80%", or empty for a new customer (who shows only the tier). */
export function rateText(r?: CustomerRating): string {
  if (!r || r.rate === null) return '';
  return `استلم ${r.delivered} من ${r.delivered + r.refused} • ${r.rate}%`;
}

/** One line per tier for the settings page: how each one is decided. */
export const TIER_RULES: { tier: CustomerTier; rule: string }[] = [
  { tier: 'new', rule: 'لا يوجد له طلب منتهٍ بعد.' },
  { tier: 'trusted', rule: 'استلم الحد الأدنى من الطلبات للثقة، ونسبة استلامه لا تقل عن نسبة الثقة.' },
  { tier: 'good', rule: 'نسبة استلامه من نسبة الجيد إلى أقل من نسبة الثقة.' },
  { tier: 'risky', rule: 'نسبة استلامه من 50% إلى أقل من نسبة الجيد، أو رفض طلبًا واحدًا فقط ونسبته أقل من نسبة الجيد.' },
  { tier: 'critical', rule: 'رفض طلبين أو أكثر ونسبة استلامه أقل من 50%، أو رفض خلال آخر 30 يومًا عدد الطلبات المحدد للخطر الشديد.' },
  { tier: 'blocked', rule: 'حظره المتجر، أو بلغ عدد طلباته المرفوضة حد الحظر التلقائي.' },
];

/**
 * The platform rating (owner, 2026-12-09): how the number did with every store on CoCo Orders,
 * counts and a tier only, never which stores (platform_rating, migration 0089).
 */
export type PlatformTier = 'new' | 'trusted' | 'good' | 'watch' | 'risky';

export interface PlatformRating {
  delivered: number;
  refused: number;
  /** null when no order of this number was shipped on the platform. */
  rate: number | null;
  /** How many stores shipped to this number (never which). */
  stores: number;
  /** Orders cancelled before shipping in the last 30 days (they are not refusals). */
  cancelled30d: number;
  tier: PlatformTier;
}

export const PLATFORM_LABELS: Record<PlatformTier, string> = {
  new: 'جديد على المنصة',
  trusted: 'موثوق على المنصة',
  good: 'جيد على المنصة',
  watch: 'تحت المراقبة',
  risky: 'خطر على المنصة',
};

export const PLATFORM_TONES: Record<PlatformTier, string> = {
  new: 'text-sky-800',
  trusted: 'text-[var(--c-brand)]',
  good: 'text-[var(--c-brand)]',
  watch: 'text-amber-800',
  risky: 'text-rose-700',
};

/** "استلم 7 من 9 في 3 متاجر", with the cancellations when there are many. */
export function platformText(r?: PlatformRating): string {
  if (!r) return '';
  const parts: string[] = [];
  if (r.rate !== null) parts.push(`استلم ${r.delivered} من ${r.delivered + r.refused} في ${r.stores} ${r.stores === 1 ? 'متجر' : r.stores === 2 ? 'متجرين' : 'متاجر'}`);
  if (r.cancelled30d >= 5) parts.push(`ألغى ${countWords(r.cancelled30d, 'order', true)} قبل الشحن خلال 30 يومًا`);
  return parts.join('، ');
}

/** One line per platform tier for the customers settings tab. */
export const PLATFORM_RULES: { tier: PlatformTier; rule: string }[] = [
  {
    tier: 'risky',
    rule: 'رفض 3 طلبات أو أكثر في متجرين على الأقل ونسبة استلامه أقل من 50%، أو رفض في متجرين خلال 30 يومًا، أو حظره 3 متاجر خلال 90 يومًا. متجر واحد وحده لا يجعل العميل خطرًا.',
  },
  { tier: 'new', rule: 'لم يُشحن له أي طلب على المنصة بعد.' },
  { tier: 'watch', rule: 'نسبة استلامه أقل من 70%، أو رفض طلبًا خلال آخر 30 يومًا.' },
  { tier: 'trusted', rule: 'استلم 5 طلبات أو أكثر من متجرين على الأقل، ونسبة استلامه 85% أو أكثر، ولم يرفض خلال 90 يومًا.' },
  { tier: 'good', rule: 'نسبة استلامه 70% أو أكثر.' },
];
