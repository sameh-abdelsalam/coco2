import React from 'react';
import { cn } from 'cn';
import type { LucideIcon } from 'lucide-react';
import { SmoothHeight } from '@/components/ui/smooth-height';
import { cardIcon } from '@/components/common/card-icon';

/**
 * A card of a settings tab: an icon (or a step number), title and hint on a light band at the top
 * of the card (owner, 2026-12-04), with an optional element (such as a status pill) at the far end.
 * The icon is chosen from the title (`cardIcon`) unless the card passes its own.
 * `className` can override the spacing between the card's blocks. The body follows its content's
 * height smoothly (`SmoothHeight`), so a card that finishes loading grows instead of jumping.
 */
export const SettingsCard: React.FC<{
  n?: number;
  title: string;
  hint?: string;
  aside?: React.ReactNode;
  className?: string;
  icon?: LucideIcon;
  children: React.ReactNode;
}> = ({ n, title, hint, aside, className, icon, children }) => {
  const Icon = icon ?? cardIcon(title);
  return (
    <section className={cn('motion-enter bg-white rounded-surface border border-[#D4D4D4] shadow-xs p-4 sm:p-5 space-y-4 overflow-hidden', className)}>
      <header className="flex items-start justify-between gap-3 -mx-4 sm:-mx-5 -mt-4 sm:-mt-5 px-4 sm:px-5 py-3 bg-[#F2F2F2] border-b border-[#D4D4D4]">
        <div className="flex items-start gap-3">
          {n !== undefined ? (
            <span className="w-8 h-8 shrink-0 rounded-icon bg-[#000000] text-[#1ED760] text-sm font-bold flex items-center justify-center">{n}</span>
          ) : (
            <span className="w-8 h-8 shrink-0 rounded-icon bg-[#000000] flex items-center justify-center">
              <Icon className="w-4 h-4 text-[#1ED760]" aria-hidden="true" />
            </span>
          )}
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#000000]">{title}</h2>
            {hint && <p className="text-xs text-[#000000] mt-0.5 leading-relaxed">{hint}</p>}
          </div>
        </div>
        {aside}
      </header>
      <SmoothHeight className="space-y-4">{children}</SmoothHeight>
    </section>
  );
};
