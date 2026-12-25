import type React from 'react';
import { DataTable, NotAvailable } from '@/components/data-table';

/**
 * A report's table in the orders table look (owner, 2026-12-14): inside the card's padding with its
 * own border and corners (never cut at the sides), the light green header row in bold, a line between rows only, every cell
 * centered with room to read, the first column (what the row is) in bold.
 */
export function ReportTable({ headers, rows }: { headers: React.ReactNode[]; rows: React.ReactNode[][] }) {
  return (
    <div className="motion-enter w-full overflow-hidden rounded-icon border border-[var(--c-line)] max-md:border-0 max-md:overflow-visible">
      <DataTable className="even-cols w-full text-center table-auto border-collapse">
        <thead>
          <tr className="bg-[var(--c-brand-soft)] border-b border-[var(--c-line-strong)] text-[var(--c-text)] text-xs font-bold">
            {headers.map((h, i) => (
              <th key={i} scope="col" className="py-3 px-2 text-center font-bold leading-tight">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--c-line)] text-xs">
          {rows.map((cells, r) => (
            <tr key={r}>
              {headers.map((_, i) => (
                <td key={i} className={`py-3 px-2 text-center align-middle ${i === 0 ? 'font-bold text-[var(--c-text)]' : 'text-[var(--c-text-2)]'}`}>
                  {cells[i] ?? <NotAvailable />}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </DataTable>
    </div>
  );
}
