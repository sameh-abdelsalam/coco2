import { startTransition } from 'react';
import { useNavigate } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import { cn } from 'cn';

export interface PageTab {
  id: string;
  label: string;
  icon: LucideIcon;
  /** The tab's own address, so a tab opens from a link and the back button moves between tabs. */
  to: string;
}

/**
 * The parts of one page as browser tabs (owner, 2026-12-09: messages, store design, abandoned carts):
 * the open tab is white and joins the line under the row, the others sit behind it in brand green with white text (owner, 2026-12-09).
 */
export function PageTabs({ tabs, active, label }: { tabs: readonly PageTab[]; active: string; label: string }) {
  const navigate = useNavigate();
  return (
    <nav aria-label={label} className="flex items-end gap-1 border-b border-[#A8A8A8] overflow-x-auto px-1">
      {tabs.map((t) => {
        const sel = t.id === active;
        const Icon = t.icon;
        return (
          <button
            key={t.id}
            type="button"
            // A tab keeps the page where it is (no jump to the top) and swaps as a transition, without a blank frame.
            onClick={() => !sel && startTransition(() => void navigate(t.to, { state: { tab: true } }))}
            aria-current={sel ? 'page' : undefined}
            className={cn(
              'motion-micro shrink-0 -mb-px inline-flex items-center gap-1.5 px-4 h-10 rounded-t-control border text-sm font-medium cursor-pointer whitespace-nowrap',
              sel
                ? 'bg-white text-[#0B5E3B] border-[#A8A8A8] border-b-white'
                : 'bg-[#0F9D58] text-white border-[#0F9D58] border-b-[#A8A8A8] hover:bg-[#0B5E3B]',
            )}
          >
            <Icon className={cn('w-4 h-4', sel ? 'text-[#0F9D58]' : 'text-white')} />
            {t.label}
          </button>
        );
      })}
    </nav>
  );
}
