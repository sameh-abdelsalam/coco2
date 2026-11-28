import React from 'react';
import { DotsSpinner } from '@/components/ui/dots-spinner';

/**
 * The one row a data table shows when it has nothing to list (owner, 2026-11-29). With a search,
 * tab or filter applied it says nothing matches (`noMatch`, which may be richer content such as a
 * reset button); with none it says the list is still empty (`empty`, for example
 * "لا توجد أكواد خصم مضافة بعد."). Pass `filtered` from `useActiveFilters`. `loading` shows the
 * loading dots instead, for a list read from the server that has no answer yet.
 */
export const EmptyTableRow: React.FC<{ colSpan: number; filtered: boolean; empty: string; noMatch: React.ReactNode; loading?: boolean }> = ({
  colSpan,
  filtered,
  empty,
  noMatch,
  loading,
}) => (
  <tr>
    <td colSpan={colSpan} className="py-12 text-center text-[#555555]">
      {loading ? <DotsSpinner className="mx-auto text-[#0F9D58]" /> : filtered ? noMatch : empty}
    </td>
  </tr>
);
