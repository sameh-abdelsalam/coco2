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
  <section className={cn('motion-enter bg-white rounded-surface border border-[#E6E6E6] shadow-xs p-4 sm:p-5 space-y-4', className)}>
    <header className="flex items-start justify-between gap-3 pb-2 border-b border-[#3A0CF0]/30">
      <div className="flex items-start gap-3">
        {n !== undefined && (
          <span className="w-8 h-8 shrink-0 rounded-icon bg-[#3A0CF0] text-white text-sm font-bold flex items-center justify-center">{n}</span>
        )}
        <div>
          <h2 className="text-sm sm:text-base font-bold text-[#333333]">{title}</h2>
          {hint && <p className="text-xs text-[#555555] mt-0.5 leading-relaxed">{hint}</p>}
        </div>
      </div>
      {aside}
    </header>
    {children}
  </section>
);
