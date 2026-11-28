import type { ReturnCase } from '@/lib/returns-store';
import type { AbandonedCart } from '@/lib/abandoned-carts-store';
import type { CollectionItem } from '@/lib/collections-store';
import type { DamagedItem } from '@/lib/damaged-store';
import { formatMoney } from '@/lib/money';

/**
 * Why a record waits for the merchant, per page (owner, 2026-11-28). Each list page shows the
 * amber "تحتاج تدخّلك" tab with these records and the reason under each row (AttentionStrip), and
 * the sidebar counter opens that tab. Orders use `needsActionReason` (order-flow/rules.ts).
 * The API counts with the same rules (services/api/internal/attention), so the numbers match.
 */

export const ATTENTION_TAB = 'attention';
export const ATTENTION_LABEL = 'تحتاج تدخّلك';

/** A return case that is not closed: money first, then where the pieces are. */
export function returnAttention(c: ReturnCase): string | undefined {
  if (c.status === 'closed') return undefined;
  if (c.moneyStatus === 'refund_pending') return 'مبلغ مستحق للعميل';
  if (c.moneyStatus === 'collect_pending') return 'مبلغ مستحق على العميل';
  if (c.status === 'received') return 'القطع وصلت وفُحصت، والحالة تنتظر الإغلاق';
  if (c.status === 'in_transit') return 'القطع في الطريق، سجّل وصولها عند الاستلام';
  return 'القطع ما زالت عند العميل';
}

/** A cart whose customer has not ordered yet. */
export const cartAttention = (c: AbandonedCart): string | undefined =>
  c.status === 'abandoned' ? 'لم يكمل العميل الطلب' : undefined;

/** Cash a carrier or courier collected and did not remit, or remitted short. */
export function collectionAttention(c: CollectionItem): string | undefined {
  if (c.status === 'held') return `حصّله ${c.holder} ولم يورّده بعد`;
  if (c.status === 'short') return `وصل ناقصًا ${formatMoney(c.shortAmount ?? 0)}، قيد المطالبة مع ${c.holder}`;
  return undefined;
}

/** A damaged piece nobody decided about yet. */
export const damagedAttention = (d: DamagedItem): string | undefined =>
  d.status === 'pending' ? 'بانتظار قرارك في القطعة' : undefined;

/** Whether the page was opened on the attention tab (the sidebar counter links to `?tab=attention`). */
export const openedOnAttention = () => new URLSearchParams(window.location.search).get('tab') === ATTENTION_TAB;
