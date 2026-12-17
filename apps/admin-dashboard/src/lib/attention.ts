import type { AbandonedCart } from '@/lib/abandoned-carts-store';

/**
 * Why a record waits for the merchant, per page (owner, 2026-11-28). Each list page shows the
 * amber "تحتاج تدخّلك" tab with these records and the reason under each row (AttentionStrip), and
 * the sidebar counter opens that tab. Return cases, collections and damaged pieces carry the
 * server's reason (`attentionReason`); orders show the status «يحتاج إجراء» instead (`actionNeed`).
 * The API counts with the same rules (services/api/internal/attention), so the numbers match.
 */

export const ATTENTION_TAB = 'attention';
export const ATTENTION_LABEL = 'تحتاج تدخّلك';

/** A cart whose customer has not ordered yet. */
export const cartAttention = (c: AbandonedCart): string | undefined => (c.status === 'abandoned' ? 'لم يكمل العميل الطلب' : undefined);

/** Whether the page was opened on the attention tab (the sidebar counter links to `?tab=attention`). */
export const openedOnAttention = () => new URLSearchParams(window.location.search).get('tab') === ATTENTION_TAB;
