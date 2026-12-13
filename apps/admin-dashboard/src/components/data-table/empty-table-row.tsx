import React from 'react';
import { DotsSpinner } from '@/components/ui/dots-spinner';

/**
 * The one row a data table shows when it has nothing to list (owner, 2026-11-29). With a search,
 * tab or filter applied it says nothing matches (`noMatch`, which may be richer content such as a
 * reset button); with none it says the list is still empty (`empty`, for example
 * "لا توجد أكواد خصم مضافة بعد."). Pass `filtered` from `useActiveFilters`. `loading` shows the
 * loading dots instead, for a list read from the server that has no answer yet; `failed` says the
 * list could not be read (a failed first load is not an empty list). While loading, the row keeps
 * the height of about ten rows, so the table does not jump from one short row to a full page.
 */
export const EmptyTableRow: React.FC<{
  colSpan: number;
  filtered: boolean;
  empty: string;
  noMatch: React.ReactNode;
  loading?: boolean;
  failed?: boolean;
  onRetry?: () => void;
}> = ({ colSpan, filtered, empty, noMatch, loading, failed, onRetry }) => (
  <tr>
    <td colSpan={colSpan} className={loading ? 'h-[30rem] text-center align-middle' : 'py-12 text-center text-[var(--c-text-2)]'}>
      {loading ? (
        <DotsSpinner className="mx-auto text-[var(--c-brand)]" />
      ) : failed ? (
        <span role="alert" className="inline-flex flex-col items-center gap-2">
          تعذّر تحميل البيانات.
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="motion-micro motion-press px-3 py-1.5 rounded-control text-xs font-bold bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-[var(--c-text)] hover:bg-[var(--c-brand-soft)] cursor-pointer"
            >
              إعادة المحاولة
            </button>
          )}
        </span>
      ) : filtered ? (
        noMatch
      ) : (
        empty
      )}
    </td>
  </tr>
);
