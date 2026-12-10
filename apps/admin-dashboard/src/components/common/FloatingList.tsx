import React, { useRef } from 'react';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';

/**
 * The floating list under a search field (owner, 2026-12-10): it opens in a portal above the whole
 * page, as wide as the field, so a card, a Collapse, a window or the next card never cuts or covers
 * it. Focus stays in the field; a click on the field keeps the list open, a click elsewhere calls
 * onClose. children is the field's box (anchored), list the rows.
 */
export function FloatingList({ open, onClose, list, children }: { open: boolean; onClose?: () => void; list: React.ReactNode; children: React.ReactElement }) {
  const anchor = useRef<HTMLDivElement>(null);
  return (
    <Popover open={open} onOpenChange={(o) => !o && onClose?.()}>
      <PopoverAnchor ref={anchor} asChild>
        {children}
      </PopoverAnchor>
      <PopoverContent
        align="start"
        sideOffset={4}
        collisionPadding={12}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        onInteractOutside={(e) => anchor.current?.contains(e.target as Node) && e.preventDefault()}
        className="w-[var(--radix-popover-trigger-width)] p-0 overflow-hidden shadow-lg"
      >
        {list}
      </PopoverContent>
    </Popover>
  );
}
