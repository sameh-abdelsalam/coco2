import { AlertTriangle } from 'lucide-react';

/**
 * A thin amber strip under a row in a "تحتاج تدخّلك" tab: the warning icon and why the record
 * waits for the merchant, with no label before it (owner, 2026-11-28). The reason comes from the page's rule (lib/attention.ts),
 * never typed by hand. Orders use the status «يحتاج إجراء» and `ActionNeedNote` instead.
 */
export function AttentionStrip({ reason, colSpan }: { reason: string | undefined; colSpan: number }) {
  if (!reason) return null;
  return (
    <tr className="bg-amber-50 border-t border-amber-200">
      <td colSpan={colSpan} className="px-3 py-1.5">
        <span className="inline-flex items-center gap-1.5 text-xs text-amber-900">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span>{reason}</span>
        </span>
      </td>
    </tr>
  );
}
