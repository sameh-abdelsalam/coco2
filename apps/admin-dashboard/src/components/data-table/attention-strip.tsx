import { AlertTriangle } from 'lucide-react';

/**
 * A thin amber strip under a row in a "تحتاج تدخّلك" tab: the warning icon and why the record
 * waits for the merchant, with no label before it (owner, 2026-11-28). The reason comes from the page's rule (lib/attention.ts, or
 * needsActionReason for orders), never typed by hand.
 */
export function AttentionStrip({ reason, colSpan }: { reason: string | undefined; colSpan: number }) {
  if (!reason) return null;
  return (
    <tr className="bg-[#F1F2F8] border-t border-[#3A4EFB]">
      <td colSpan={colSpan} className="px-3 py-1.5">
        <span className="inline-flex items-center gap-1.5 text-xs text-[#252943]">
          <AlertTriangle className="w-3.5 h-3.5 text-[#252943] shrink-0" />
          <span>{reason}</span>
        </span>
      </td>
    </tr>
  );
}
