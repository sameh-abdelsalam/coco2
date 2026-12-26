import React, { useRef } from 'react';
import { useOpenInView } from '@/hooks/use-open-in-view';
import { usePresence } from '@/hooks/use-presence';

/**
 * The details row under a table row (every accordion in every table). It opens and closes
 * smoothly: height and opacity together (`motion-accordion`), and while it closes it keeps the
 * last content on screen so nothing changes or jumps (owner, 2026-11-28).
 *
 * The padding lives inside the animated wrapper, so the row grows from nothing to its full
 * height. Switching between panels of the same open row only swaps the content.
 */
export function AccordionRow({
  open,
  colSpan,
  className,
  id,
  cellClassName = 'px-3 py-2.5',
  children,
}: {
  open: boolean;
  colSpan: number;
  /** Row classes, usually DETAILS_ROW (light grey with the red line). */
  className?: string;
  id?: string;
  /** Padding of the content (default: the table details padding). */
  cellClassName?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLTableRowElement>(null);
  useOpenInView(open, ref, (row) => row.previousElementSibling); // the record's own row is its start
  const presence = usePresence(open ? { children } : null);
  if (!presence.mounted) return null;
  return (
    <tr ref={ref} id={id} className={className}>
      <td colSpan={colSpan} className="p-0">
        <div className="motion-accordion" data-state={presence.state} inert={presence.state === 'closed'} aria-hidden={presence.state === 'closed' || undefined}>
          <div>
            <div className={cellClassName}>{presence.value.children}</div>
          </div>
        </div>
      </td>
    </tr>
  );
}
