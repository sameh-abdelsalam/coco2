import { AlertTriangle } from 'lucide-react';

/**
 * A thin amber strip under a row in a "تحتاج تدخّلك" tab: why the record waits for the merchant
 * (owner, 2026-11-28). The reason comes from the page's rule (lib/attention.ts, or
 * needsActionReason for orders), never typed by hand.
 */
export function AttentionStrip({ reason, colSpan }: { reason: string | undefined; colSpan: number }) {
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
