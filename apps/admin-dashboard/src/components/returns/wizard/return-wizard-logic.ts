import type { FieldErrors } from '@/components/common/form';
import type { ItemCondition, ReturnCase, ReturnStatus, ReturnType } from '@/lib/returns-store';
import type { FullOrder } from '@/types';

/** One piece of the order while the merchant picks what comes back. */
export interface LineDraft {
  name: string;
  variant?: string;
  ordered: number;
  unitPrice: number;
  include: boolean;
  quantity: number;
  condition: ItemCondition;
  /** Exchange only: the product, variant and price sent instead (default: the same piece). */
  newName: string;
  newVariant: string;
  newPrice: number;
  /** Stock of the picked replacement, when picked from the list (undefined: the same piece, not yet checked). */
  newStock?: number;
}

/** Refused pieces were never handed over: they are on their way back with the courier. */
export const startStatus = (type: ReturnType): ReturnStatus => (type === 'refusal' ? 'in_transit' : 'awaiting');

export type WizardStepId = 'order' | 'type' | 'items' | 'money' | 'review';

/** One clear question per step, in order. */
export const WIZARD_STEPS: { id: WizardStepId; label: string; question: string; hint: string }[] = [
  { id: 'order', label: 'الطلب', question: 'ما الطلب المقصود؟', hint: 'ابحث برقم الطلب أو اسم العميل أو رقم الموبايل.' },
  { id: 'type', label: 'ماذا حدث', question: 'ماذا حدث في هذا الطلب؟', hint: 'اختر الحالة، ثم حدد من المسؤول عنها.' },
  {
    id: 'items',
    label: 'القطع',
    question: 'ما القطع الراجعة؟',
    hint: 'اختر القطع وكميتها وحالتها المتوقعة. تُؤكَّد الحالة عند وصول القطع، ووقتها ترجع السليمة إلى المخزون والتالفة إلى صفحة التوالف.',
  },
  { id: 'money', label: 'الشحن والمبالغ', question: 'كم تكلفة الشحن ومن يدفعها؟', hint: 'الأرقام محسوبة تلقائيًا من طريقة الشحن الافتراضية، ويمكنك تعديلها.' },
  { id: 'review', label: 'المراجعة', question: 'راجع البيانات قبل الحفظ', hint: 'تأكد من كل شيء، ويمكنك الرجوع لأي خطوة لتعديلها.' },
];

/**
 * The order's pieces that can still come back. `returned` (pieces already in other return or
 * exchange cases) is taken off, so a piece is never returned twice.
 */
export const linesFromOrder = (o: FullOrder | undefined, all: boolean, returned?: Map<string, number>): LineDraft[] =>
  (o?.items ?? [])
    .map((i) => ({ i, left: i.quantity - (returned?.get(`${i.name}|${i.variant ?? ''}`) ?? 0) }))
    .filter(({ left }) => left > 0)
    .map(({ i, left }) => ({
      name: i.name,
      variant: i.variant,
      ordered: left,
      unitPrice: i.unitPrice,
      include: all,
      quantity: left,
      condition: 'good',
      newName: i.name,
      newVariant: i.variant ?? '',
      newPrice: i.unitPrice,
    }));

/**
 * The fresh lines (after the order's other cases arrive) keeping what the merchant already chose:
 * a choice stays, only capped to the pieces still left; a fully returned piece leaves the list.
 */
export const mergeLines = (fresh: LineDraft[], prev: LineDraft[]): LineDraft[] =>
  fresh.map((f) => {
    const p = prev.find((x) => x.name === f.name && (x.variant ?? '') === (f.variant ?? ''));
    return p ? { ...p, ordered: f.ordered, quantity: Math.min(p.quantity, f.ordered) } : f;
  });

export const linesFromCase = (c: ReturnCase): LineDraft[] =>
  c.items.map((i) => ({ ...i, ordered: i.quantity, include: true, newName: i.name, newVariant: i.variant ?? '', newPrice: i.unitPrice }));

/** Errors of one step, keyed by field. */
export function validateStep(
  id: WizardStepId,
  s: { hasOrder: boolean; chosen: LineDraft[]; type: ReturnType; share: number; shipping: number; typeBlocked?: string; refundTo?: string },
): FieldErrors {
  const e: FieldErrors = {};
  if (id === 'order' && !s.hasOrder) e.order = 'اختر الطلب أولًا.';
  if (id === 'type' && s.typeBlocked) e.type = s.typeBlocked;
  if (id === 'items' && s.chosen.length === 0) e.items = 'اختر قطعة واحدة على الأقل.';
  if (id === 'items' && s.type === 'exchange' && s.chosen.some((l) => !l.newName.trim())) e.items = 'اختر القطعة البديلة لكل قطعة.';
  if (id === 'items' && s.type === 'exchange' && s.chosen.some((l) => l.newStock !== undefined && l.newStock < l.quantity))
    e.items = 'إحدى القطع البديلة غير متاحة في المخزون بالكمية المطلوبة. اختر قطعة متاحة أو قلّل الكمية.';
  if (id === 'money' && (s.share < 0 || s.share > s.shipping)) e.share = 'ما يدفعه العميل من الشحن لا يزيد على تكلفة الشحن.';
  if (id === 'money' && s.refundTo !== undefined && !s.refundTo.trim()) e.refundTo = 'اكتب الرقم أو الحساب الذي سيُرد إليه المبلغ.';
  return e;
}

/** Why this case type cannot be registered for the order in its current status. */
export function caseTypeBlocked(o: FullOrder | undefined, type: ReturnType): string | undefined {
  if (!o) return undefined;
  const shippedNotDelivered = o.deliveryStatus === 'shipped';
  const delivered = o.deliveryStatus === 'delivered' || o.deliveryStatus === 'partial_return';
  if (type === 'refusal' && !shippedNotDelivered)
    return delivered ? 'الطلب وصل للعميل، فسجّله مرتجعًا لا رفضًا.' : `رفض الاستلام يكون بعد خروج الشحنة. الطلب الآن «${o.deliveryStatusLabel}»، ويمكنك إلغاؤه من صفحة الطلب.`;
  if (type !== 'refusal' && !delivered) return `المرتجع والاستبدال يكونان بعد توصيل الطلب. الطلب الآن «${o.deliveryStatusLabel}».`;
  return undefined;
}

/** Days since the order was delivered, read from its activity log (undefined when it was not delivered). */
export function daysSinceDelivery(o: FullOrder | undefined): number | undefined {
  const line = [...(o?.history ?? [])].reverse().find((e) => e.kind === 'delivery' && e.text.startsWith('تم التوصيل'));
  const at = line ? new Date(line.at).getTime() : NaN;
  return Number.isNaN(at) ? undefined : Math.floor((Date.now() - at) / 86400000);
}
