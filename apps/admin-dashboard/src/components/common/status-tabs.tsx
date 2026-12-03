import { AlertTriangle } from 'lucide-react';
import { cn } from 'cn';

/** Status tabs with live counters, without a container. Generic over the tab id so typed page state fits. */
export const StatusTabs = <Id extends string>({
  tabs,
  value,
  onChange,
}: {
  /** `attention`: the tab of items that wait for the merchant, in amber with a warning icon. */
  tabs: { id: Id; label: string; count: number; attention?: boolean }[];
  value: Id;
  onChange: (id: Id) => void;
}) => (
  <div className="flex flex-wrap items-center gap-1.5 py-0.5">
    {tabs.map((t) => {
      const sel = value === t.id;
      return (
        <button
          key={t.id}
          type="button"
          aria-pressed={sel}
          onClick={() => onChange(t.id)}
          className={cn(
            'px-2.5 py-1 rounded-control text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs border',
            t.attention
              ? sel
                ? 'bg-[#B86E00] text-white border-[#B86E00] shadow-xs'
                : 'bg-[#FFF3DC] text-[#7A4A00] border-[#E7B45C] hover:bg-[#FFEBC4]'
              : sel
                ? 'bg-[#1DB954] text-[#000000] border-[#1DB954] shadow-xs'
                : 'bg-white text-[#000000] hover:bg-[#F2F2F2] border-[#D4D4D4] hover:border-[#1ED760]',
          )}
        >
          {t.attention && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
          <span>{t.label}</span>
          {/* The count sits on the button itself, no badge behind it (owner, 2026-12-04). */}
          <span className={cn('text-xs font-bold', sel ? 'text-inherit' : t.attention && t.count > 0 ? 'text-[#7A4A00]' : t.count > 0 ? 'text-[#000000]' : 'text-[#000000]')}>
            {t.count}
          </span>
        </button>
      );
    })}
  </div>
);
