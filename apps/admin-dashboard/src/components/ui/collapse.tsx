import React from 'react';
import { cn } from 'cn';
import { usePresence } from '@/hooks/use-presence';

/**
 * Anything that opens and closes in place (filter panels, extra options under a switch, collapsible
 * sections): height and opacity animate together on opening and on closing (`motion-accordion`),
 * and the last content stays on screen while it closes (owner, 2026-11-28). Table details rows use
 * AccordionRow, which is built the same way.
 *
 * Spacing above the content goes in `innerClassName` (for example `pt-2.5`), not on a parent's
 * `space-y-*`, so it collapses with the content instead of jumping at the end.
 */
export function Collapse({ open, className, innerClassName, children }: { open: boolean; className?: string; innerClassName?: string; children: React.ReactNode }) {
  const presence = usePresence(open ? { children } : null);
  if (!presence.mounted) return null;
  return (
    <div className={cn('motion-accordion !mt-0', className)} data-state={presence.state} inert={presence.state === 'closed'} aria-hidden={presence.state === 'closed' || undefined}>
      <div>
        <div className={innerClassName}>{presence.value.children}</div>
      </div>
    </div>
  );
}
