import { AlertTriangle } from 'lucide-react';
import type { FullOrder } from '@/types';
import { needsActionReason } from '@/lib/order-flow/rules';

/**
 * A thin amber strip under an order in the "تحتاج تدخّلك" tab: why the order waits for the merchant
 * (owner, 2026-11-28). The reason comes from the order rules (`needsActionReason`), never typed by hand.
 */
export function NeedsActionStrip({ order, colSpan }: { order: FullOrder; colSpan: number }) {
  const reason = needsActionReason(order);
  if (!reason) return null;
  return (
    <tr className="bg-amber-50 border-t border-amber-200">
      <td colSpan={colSpan} className="px-3 py-1.5">
        <span className="inline-flex items-center gap-1.5 text-xs text-amber-900">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span className="text-amber-700">سبب الانتظار:</span>
          <span>{reason}</span>
        </span>
      </td>
    </tr>
  );
}
