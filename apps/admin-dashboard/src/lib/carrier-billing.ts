import type { FieldErrors } from '@/components/common/form'
import { formatMoney } from '@/lib/money'
import type { BillingMode, ShippingBilling } from '@/lib/integrations-store'

/**
 * How a store pays a shipping company (owner, 2026-11-28): the modes, their wording, and the
 * account rules. The API applies the same rules (services/api/internal/integrations/billing.go).
 * The balance and the amount owed change only through account movements (shipments, top-ups,
 * payments, corrections), never through a settings save.
 */

export const BILLING_MODES: { id: BillingMode; label: string; hint: string }[] = [
  {
    id: 'deduct',
    label: 'تُخصم من المبالغ المحصّلة',
    hint: 'تحصّل الشركة المبالغ من العملاء، ثم تحوّلها إليك بعد أن تخصم منها سعر الشحن ورسومها.',
  },
  {
    id: 'per_shipment',
    label: 'دفع مباشر لكل شحنة',
    hint: 'تدفع سعر كل شحنة بنفسك: بمحفظة أو إنستاباي أو نقدًا للمندوب أو في فرع الشركة.',
  },
  {
    id: 'prepaid',
    label: 'رصيد مدفوع مقدمًا',
    hint: 'تشحن رصيدًا لدى الشركة، ويُخصم منه سعر كل شحنة.',
  },
  {
    id: 'deposit',
    label: 'تأمين ثابت لدى الشركة',
    hint: 'تودع مبلغًا ثابتًا متفقًا عليه، ويُخصم منه سعر كل شحنة، ثم تكمله إلى المبلغ المتفق عليه.',
  },
  {
    id: 'invoice',
    label: 'فاتورة آخر الشهر',
    hint: 'تُجمع أسعار الشحنات طوال الشهر، وتدفعها للشركة مرة واحدة في نهايته.',
  },
]

export type Settlement = NonNullable<ShippingBilling['settlement']>
export const SETTLEMENTS: { id: Settlement; label: string }[] = [
  { id: 'daily', label: 'كل يوم' },
  { id: 'weekly', label: 'كل أسبوع' },
  { id: 'every_days', label: 'كل عدد من الأيام' },
]

export type PayMethod = NonNullable<ShippingBilling['payMethod']>
export const PAY_METHODS: { id: PayMethod; label: string }[] = [
  { id: 'wallet', label: 'محفظة إلكترونية' },
  { id: 'instapay', label: 'إنستاباي' },
  { id: 'cash_courier', label: 'نقدًا لمندوب الشركة' },
  { id: 'cash_branch', label: 'نقدًا في فرع الشركة' },
]

export type PayTiming = NonNullable<ShippingBilling['payTiming']>
export const PAY_TIMINGS: { id: PayTiming; label: string; hint: string }[] = [
  {
    id: 'at_pickup',
    label: 'فورًا عند تسليم الشحنة للمندوب',
    hint: 'تدفع سعر كل شحنة في نفس اللحظة التي يأخذها فيها المندوب، فلا يتبقى عليك مبلغ للشركة.',
  },
  {
    id: 'later',
    label: 'بعد الشحن، على دفعات',
    hint: 'يسلّمك المندوب الشحنات بدون دفع، ويُجمع سعرها كمبلغ مستحق عليك للشركة. كلما دفعت جزءًا منه تسجّله من زر «تسجيل دفع للشركة».',
  },
]

/** Where money for a top-up or a payment goes: the same channels as paying per shipment. */
export const ACCOUNT_CHANNELS = PAY_METHODS

export const payMethodLabel = (id?: string) => PAY_METHODS.find((m) => m.id === id)?.label ?? ''

/** The account holds the store's money (prepaid, deposit). */
export const usesBalance = (b?: ShippingBilling) => b?.mode === 'prepaid' || b?.mode === 'deposit'

/** The account holds what the store owes (invoice, per shipment paid later). */
export const usesOwed = (b?: ShippingBilling) => b?.mode === 'invoice' || (b?.mode === 'per_shipment' && b.payTiming !== 'at_pickup')

/** A prepaid balance or a deposit below its alert amount. */
export const isLowBalance = (b?: ShippingBilling) => usesBalance(b) && b!.lowBalanceAt !== undefined && (b!.balance ?? 0) < b!.lowBalanceAt

/** What a deposit needs to be back at the agreed amount. */
export const depositShortfall = (b?: ShippingBilling) => (b?.mode === 'deposit' ? Math.max((b.depositAmount ?? 0) - (b.balance ?? 0), 0) : 0)

/** One line on how often a company paid from its collections remits them. */
export function settlementText(b?: ShippingBilling): string {
  if (b?.mode !== 'deduct' || !b.settlement) return ''
  if (b.settlement === 'every_days') return `تحوّل الشركة المبالغ كل ${b.settleDays ?? 0} يوم بعد خصم رسومها.`
  return `تحوّل الشركة المبالغ ${b.settlement === 'daily' ? 'كل يوم' : 'كل أسبوع'} بعد خصم رسومها.`
}

/** Checks a billing setting, one message per field (the API checks the same). */
export function validateBilling(b: ShippingBilling): FieldErrors {
  const e: FieldErrors = {}
  if (b.mode === 'deduct' && b.settlement === 'every_days' && !(b.settleDays && b.settleDays >= 1 && b.settleDays <= 60))
    e.settleDays = 'عدد الأيام يكون من 1 إلى 60.'
  if (b.mode === 'per_shipment') {
    if (!b.payMethod) e.payMethod = 'اختر طريقة الدفع للشركة.'
    if (!b.payTiming) e.payTiming = 'اختر موعد الدفع.'
  }
  if (b.mode === 'deposit' && !(b.depositAmount && b.depositAmount > 0)) e.depositAmount = 'اكتب مبلغ التأمين المتفق عليه مع الشركة.'
  return e
}

/** A settings save keeps the account amounts the movements produced (the API does the same). */
export function keepAccount(saved: ShippingBilling | undefined, current: ShippingBilling | undefined): ShippingBilling | undefined {
  if (!saved) return saved
  return { ...saved, balance: current?.balance, owed: current?.owed }
}

export type AccountEntryKind = 'charge' | 'paid' | 'topup' | 'payment' | 'adjust'

export const ENTRY_LABELS: Record<AccountEntryKind, string> = {
  charge: 'شحنة',
  paid: 'شحنة مدفوعة عند الاستلام',
  topup: 'إضافة رصيد',
  payment: 'دفع للشركة',
  adjust: 'تصحيح',
}

/** What the merchant records from the account panel. adjust: `amount` is the new value. */
export interface AccountAction {
  kind: 'topup' | 'payment' | 'adjust'
  amount: number
  channel?: string
  reference?: string
  note?: string
}

/**
 * Applies an action to a billing setting. Returns the new setting and the signed change, or an
 * error when the action does not fit the mode (same rules as RecordAccount in the API).
 */
export function applyAccountAction(b: ShippingBilling, a: AccountAction): { billing: ShippingBilling; change: number; after: number } | string {
  const balance = usesBalance(b)
  if (a.kind === 'topup' && balance && a.amount > 0) {
    const after = (b.balance ?? 0) + a.amount
    return { billing: { ...b, balance: after }, change: a.amount, after }
  }
  if (a.kind === 'payment' && usesOwed(b)) {
    if (!(a.amount > 0)) return 'اكتب المبلغ المدفوع.'
    if (a.amount > (b.owed ?? 0)) return `المبلغ أكبر من المستحق للشركة (${formatMoney(b.owed ?? 0)}).`
    const after = (b.owed ?? 0) - a.amount
    return { billing: { ...b, owed: after }, change: a.amount, after }
  }
  if (a.kind === 'adjust' && (balance || usesOwed(b))) {
    if (!a.note?.trim()) return 'اكتب سبب التصحيح.'
    if (!balance && a.amount < 0) return 'المبلغ المستحق لا يكون أقل من صفر.'
    const before = balance ? b.balance ?? 0 : b.owed ?? 0
    return { billing: balance ? { ...b, balance: a.amount } : { ...b, owed: a.amount }, change: a.amount - before, after: a.amount }
  }
  return 'هذه الحركة لا تناسب طريقة الدفع لهذه الشركة.'
}

/**
 * Charges one shipment to the account: taken from a balance or a deposit, added to what is owed,
 * or recorded as paid on pickup. Undefined when the company takes its price from the collections.
 */
export function chargeShipment(b: ShippingBilling, name: string, cost: number): { billing: ShippingBilling; kind: AccountEntryKind; after: number; text: string } | undefined {
  if (cost <= 0) return undefined
  if (usesBalance(b)) {
    const after = (b.balance ?? 0) - cost
    return { billing: { ...b, balance: after }, kind: 'charge', after, text: `. خُصم ${formatMoney(cost)} من رصيد ${name}، والمتبقي ${formatMoney(after)}` }
  }
  if (b.mode === 'per_shipment' && b.payTiming === 'at_pickup')
    return { billing: b, kind: 'paid', after: 0, text: `. دُفع ${formatMoney(cost)} إلى ${name} عند استلام الشحنة` }
  if (usesOwed(b)) {
    const after = (b.owed ?? 0) + cost
    return { billing: { ...b, owed: after }, kind: 'charge', after, text: `. أُضيف ${formatMoney(cost)} إلى المبلغ المستحق إلى ${name}، والإجمالي ${formatMoney(after)}` }
  }
  return undefined
}
