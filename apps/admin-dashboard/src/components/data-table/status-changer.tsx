import { Check } from 'lucide-react';
import { cn } from 'cn';

export interface StatusOption {
  id: string;
  label: string;
  /** Solid background used when the option is selected (for example bg-[#00A844]). */
  solid: string;
}

/**
 * Status buttons: the selected one is filled with its color and white text, the others are plain
 * white. `inline` (table accordions) puts the text on the right and the buttons beside it;
 * otherwise (floating windows) the title sits above the buttons. Its text gets tatweel in tables too.
 */
export function StatusChanger({ title, options, value, onChange, inline }: { title: string; options: StatusOption[]; value: string; onChange: (id: string) => void; inline?: boolean }) {
  return (
    <div data-tatweel="1" className={cn('motion-enter w-full text-xs', inline ? 'flex flex-wrap items-center gap-x-3 gap-y-2 text-right' : 'text-center')}>
      <p className={inline ? 'shrink-0 text-xs font-bold text-[#526174]' : 'text-[11px] text-[#526174] pb-1.5 mb-2.5 border-b border-[#00A844]/30'}>{title}</p>
      <div role="radiogroup" aria-label={title} className={cn('flex flex-wrap gap-1.5', !inline && 'justify-center')}>
        {options.map((o) => {
          const active = value === o.id;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(o.id)}
              className={cn(
                'motion-micro motion-press px-3 py-1.5 rounded-control text-xs font-bold border cursor-pointer inline-flex items-center gap-1.5',
                active ? `${o.solid} text-white border-transparent` : 'bg-white text-[#17212F] border-[#C5CED9]',
              )}
            >
              {active && <Check className="w-3.5 h-3.5" />}
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
