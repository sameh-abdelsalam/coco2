import type React from 'react';
import { cn } from 'cn';
import { DataTable } from './data-table';

/**
 * A small bordered table for details (owner, 2026-11-29): an outer border with the 7px radius, a
 * light green header row, a line between every column and every row, centered cells. Used for
 * label/value details (`AccordionFields`), money movements, and the product or variant lists inside
 * accordions and pages, so every such block reads as one neat table.
 */
export function DetailsTable({
  headers,
  rows,
  className,
}: {
  headers: React.ReactNode[];
  /** One array of cells per row, in the same order as the headers. */
  rows: React.ReactNode[][];
  className?: string;
}) {
  return (
    <div className={cn('motion-enter w-full overflow-hidden rounded-icon border border-[var(--c-line)] bg-[var(--c-surface)]', className)}>
      <DataTable plain className="even-cols w-full table-auto border-collapse text-center text-xs">
        <thead>
          <tr className="bg-[var(--c-brand-soft)] text-[11px] text-[var(--c-text-2)]">
            {headers.map((h, i) => (
              <th key={i} scope="col" className={cellCls}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr className="border-t border-[var(--c-line)]">
              <td colSpan={Math.max(headers.length, 1)} className={cn(cellCls, 'text-[var(--c-muted)]')}>
                لا توجد بيانات
              </td>
            </tr>
          )}
          {rows.map((cells, r) => (
            <tr key={r} className="border-t border-[var(--c-line)]">
              {headers
                .map((_, i) => cells[i] ?? <NotAvailable key={`empty-${i}`} />)
                .map((c, i) => (
                  <td key={i} className={cn(cellCls, 'text-[var(--c-text)] whitespace-normal break-words')}>
                    {c}
                  </td>
                ))}
            </tr>
          ))}
        </tbody>
      </DataTable>
    </div>
  );
}

/** Every cell: padding and a line on its left side, except the last (leftmost in RTL) column. */
const cellCls = 'px-2 py-1.5 align-middle border-l border-[var(--c-line)] last:border-l-0';

/** The muted text shown in a cell that has no value. */
// «لا يوجد», not «غير متوفر»: an empty cell means there is nothing (no channel, no reference), not
// that CoCo Orders failed to find a value (third live review, G-9 and G-13).
export const NotAvailable = () => <span className="text-[var(--c-muted)]">لا يوجد</span>;
