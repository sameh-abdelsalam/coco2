import React from 'react';
import { cn } from 'cn';

/**
 * A card of a settings tab: optional step number, title and hint over a thin green divider,
 * with an optional element (such as a status pill) at the far end of the header.
 * `className` can override the spacing between the card's blocks.
 */
export const SettingsCard: React.FC<{ n?: number; title: string; hint?: string; aside?: React.ReactNode; className?: string; children: React.ReactNode }> = ({
  n,
  title,
  hint,
  aside,
  className,
  children,
}) => (
  <section className={cn('motion-enter bg-white rounded-surface border border-[#C5CED9] shadow-xs p-4 sm:p-5 space-y-4', className)}>
    <header className="flex items-start justify-between gap-3 pb-2 border-b border-[#00A844]/30">
      <div className="flex items-start gap-3">
        {n !== undefined && (
          <span className="w-8 h-8 shrink-0 rounded-icon bg-[#00A844] text-white text-sm font-bold flex items-center justify-center">{n}</span>
        )}
        <div>
          <h2 className="text-sm sm:text-base font-bold text-[#17212F]">{title}</h2>
          {hint && <p className="text-xs text-[#526174] mt-0.5 leading-relaxed">{hint}</p>}
        </div>
      </div>
      {aside}
    </header>
    {children}
  </section>
);
