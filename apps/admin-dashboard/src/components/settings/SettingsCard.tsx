import React from 'react';
import { cn } from 'cn';
import { SmoothHeight } from '@/components/ui/smooth-height';

/**
 * A card of a settings tab: optional step number, title and hint over a thin green divider,
 * with an optional element (such as a status pill) at the far end of the header.
 * `className` can override the spacing between the card's blocks. The body follows its content's
 * height smoothly (`SmoothHeight`), so a card that finishes loading grows instead of jumping.
 */
export const SettingsCard: React.FC<{ n?: number; title: string; hint?: string; aside?: React.ReactNode; className?: string; children: React.ReactNode }> = ({
  n,
  title,
  hint,
  aside,
  className,
  children,
}) => (
  <section className={cn('motion-enter bg-white rounded-surface border border-[#C8C8C8] shadow-xs p-4 sm:p-5 space-y-4', className)}>
    <header className="flex items-start justify-between gap-3 pb-2 border-b border-[#0F9D58]/30">
      <div className="flex items-start gap-3">
        {n !== undefined && <span className="w-8 h-8 shrink-0 rounded-icon bg-[#0F9D58] text-white text-sm font-bold flex items-center justify-center">{n}</span>}
        <div>
          <h2 className="text-sm sm:text-base font-bold text-[#333333]">{title}</h2>
          {hint && <p className="text-xs text-[#555555] mt-0.5 leading-relaxed">{hint}</p>}
        </div>
      </div>
      {aside}
    </header>
    <SmoothHeight className="space-y-4">{children}</SmoothHeight>
  </section>
);
