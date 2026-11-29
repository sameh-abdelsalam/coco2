/**
 * The customer's delivery rating and tier (owner, 2026-11-29). The rules are decided only on the
 * server, in the SQL function customer_rating (migration 0034), and arrive with every customer
 * (`rating`) and order (`customerTier`). This file only names, colors and explains them, so the
 * dashboard never computes a tier itself.
 */

export type CustomerTier = 'new' | 'trusted' | 'good' | 'risky' | 'critical' | 'blocked'

/** A customer's record over the counted orders (the newest 10 finished orders of the last 12 months by default). */
export interface CustomerRating {
  /** Received orders, returned and exchanged ones included (the customer received them). */
  delivered: number
  refused: number
  returned: number
  refused30d: number
  /** Percent of received orders; null for a new customer (never shown as 0% or 100%). */
  rate: number | null
  /** Returned orders out of received ones, for display only (it never lowers the rate). */
  returnRate: number
  tier: CustomerTier
}

export const TIER_LABELS: Record<CustomerTier, string> = {
  new: 'عميل جديد',
  trusted: 'موثوق',
  good: 'جيد',
  risky: 'خطر',
  critical: 'خطر جدًا',
  blocked: 'محظور',
}

/** What each tier needs before shipping (the label of the order's next step). */
export const TIER_ACTIONS: Record<CustomerTier, string> = {
  new: 'تأكيد واتساب إجباري',
  trusted: 'تأكيد تلقائي',
  good: 'تأكيد واتساب',
  risky: 'تأكيد واتساب + مكالمة',
  critical: 'مكالمة + عربون قبل الشحن',
  blocked: 'الرقم محظور',
}

/** The same in one full sentence for the order page. */
export const TIER_ADVICE: Record<CustomerTier, string> = {
  new: 'أول طلب لهذا العميل: يلزم تأكيد الطلب عبر واتساب قبل الشحن، ولا يُؤكد تلقائيًا.',
  trusted: 'عميل يستلم طلباته: يُؤكد الطلب تلقائيًا، إلا إذا بلغ مبلغ المكالمة فيلزم الاتصال به.',
  good: 'نسبة استلام جيدة: يكفي تأكيد الطلب عبر واتساب قبل الشحن.',
  risky: 'العميل رفض عددًا من طلباته: يلزم تأكيد واتساب ثم مكالمة هاتفية قبل الشحن.',
  critical: 'العميل يرفض أغلب طلباته أو رفض أكثر من طلب مؤخرًا: يلزم الاتصال به وتسجيل عربون قبل تجهيز الطلب.',
  blocked: 'هذا الرقم محظور، والمتجر لا يقبل منه طلبات جديدة.',
}

/** Badge colors: text and background in the tier's tone. */
export const TIER_TONES: Record<CustomerTier, string> = {
  new: 'bg-sky-50 text-sky-800 border-sky-200',
  trusted: 'bg-[#DCFCE7] text-[#15803D] border-green-200',
  good: 'bg-[#EAF7F0] text-[#0B5E3B] border-[#C8C8C8]',
  risky: 'bg-amber-50 text-amber-800 border-amber-200',
  critical: 'bg-rose-50 text-rose-700 border-rose-200',
  blocked: 'bg-rose-100 text-rose-800 border-rose-300',
}

/** "استلم 8 من 10 • 80%", or empty for a new customer (who shows only the badge). */
export function rateText(r?: CustomerRating): string {
  if (!r || r.rate === null) return ''
  return `استلم ${r.delivered} من ${r.delivered + r.refused} • ${r.rate}%`
}

/** One line per tier for the settings page: how each one is decided. */
export const TIER_RULES: { tier: CustomerTier; rule: string }[] = [
  { tier: 'new', rule: 'لا يوجد له طلب منتهٍ بعد.' },
  { tier: 'trusted', rule: 'استلم الحد الأدنى من الطلبات للثقة، ونسبة استلامه لا تقل عن نسبة الثقة.' },
  { tier: 'good', rule: 'نسبة استلامه من 75% إلى أقل من نسبة الثقة.' },
  { tier: 'risky', rule: 'نسبة استلامه من 50% إلى 74%.' },
  { tier: 'critical', rule: 'نسبة استلامه أقل من 50%، أو رفض خلال آخر 30 يومًا عدد الطلبات المحدد للخطر الشديد.' },
  { tier: 'blocked', rule: 'حظرته بنفسك، أو بلغ عدد طلباته المرفوضة حد الحظر التلقائي.' },
]
