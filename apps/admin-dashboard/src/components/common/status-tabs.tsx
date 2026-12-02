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
                ? 'bg-amber-500 text-white border-amber-600 shadow-xs'
                : 'bg-amber-50 text-amber-900 border-amber-400 hover:bg-amber-100'
              : sel
                ? 'bg-[#0F9D58] text-white border-[#0F9D58] shadow-xs'
                : 'bg-white text-[#333333] hover:bg-[#EAF7F0] border-[#C8C8C8] hover:border-[#A8A8A8]',
          )}
        >
          {t.attention && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
          <span>{t.label}</span>
          <span
            className={cn(
              'text-[10px] min-w-[17px] h-[17px] px-1 rounded-badge flex items-center justify-center font-bold',
              sel
                ? 'bg-white/25 text-white'
                : t.attention && t.count > 0
                  ? 'bg-amber-500 text-white'
                  : t.count > 0
                    ? 'bg-[#EAF7F0] text-[#0B5E3B] border border-[#0F9D58]/30'
                    : 'bg-[#EAF7F0] text-[#555555]',
            )}
          >
            {t.count}
          </span>
        </button>
      );
    })}
  </div>
);
