import React, { useLayoutEffect, useRef } from 'react';
import { cn } from 'cn';

const ACTIONS = 'إجراءات';
const PICTURE = 'الصورة';

/** Writes each cell's column title on the cell, and its place in the card; the phone CSS draws them. */
export function labelCells(table: HTMLTableElement, plain: boolean) {
  const heads = [...(table.tHead?.rows[0]?.cells ?? [])];
  const pickAll = heads[0]?.querySelector('input');
  if (pickAll) heads[0].dataset.label = pickAll.getAttribute('aria-label') ?? '';
  const titles = heads.map((h) => h.textContent?.trim() ?? '');
  const first = pickAll ? 1 : 0;
  const head = titles[first] === PICTURE ? first + 1 : first;
  const placeOf = (i: number) => {
    if (pickAll && i === 0) return 'pick';
    if (titles[i] === PICTURE && i < head) return 'picture';
    if (!plain && i === head) return 'head';
    return titles[i] === ACTIONS ? 'actions' : 'field';
  };
  const fields = titles.map((_, i) => i).filter((i) => placeOf(i) === 'field');
  // An odd count leaves half a line empty: the last field takes the whole line.
  const wide = fields.length % 2 ? fields[fields.length - 1] : -1;
  for (const body of table.tBodies)
    for (const row of body.rows) {
      if (row.cells[0]?.hasAttribute('colspan')) continue;
      [...row.cells].forEach((cell, i) => {
        cell.dataset.label = titles[i] ?? '';
        cell.dataset.cell = placeOf(i);
        cell.toggleAttribute('data-wide', i === wide);
      });
    }
}

/**
 * Every table of the dashboard. On a computer it is a plain table; on a phone it is never a table
 * (owner, 2026-12-25): each row is a card, the column's title above its value, the first column as
 * the card's title, the row's actions under it at a finger's size (`.data-table`, index.css).
 * `plain`: a details table, whose rows are parts of a card already, so they carry no box or title.
 */
export function DataTable({ plain = false, className, children }: { plain?: boolean; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLTableElement>(null);
  useLayoutEffect(() => {
    const table = ref.current!;
    const label = () => labelCells(table, plain);
    label();
    // Rows come and go without this component drawing again (a page of a list, an opened row).
    const seen = new MutationObserver(label);
    seen.observe(table, { childList: true, characterData: true, subtree: true });
    return () => seen.disconnect();
  }, [plain]);
  return (
    <table ref={ref} data-plain={plain || undefined} className={cn('data-table', className)}>
      {children}
    </table>
  );
}
