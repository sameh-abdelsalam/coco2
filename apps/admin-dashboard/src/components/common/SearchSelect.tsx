import { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { cn } from 'cn';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';

const inputCls =
  'motion-micro h-10 w-full pr-9 pl-3 rounded-control border border-[#C8C8C8] bg-white text-sm text-[#333333] placeholder:text-[#737373] focus:outline-none focus:border-[#0F9D58] focus:ring-1 focus:ring-[#0F9D58]';

export interface SelectOption {
  value: string;
  label: string;
}

/**
 * The one picker of the dashboard (never a native select): type to filter, pick from the floating
 * list. onChange fires only on a pick; text left unpicked goes back to the chosen option.
 */
export function SearchSelect({
  value,
  onChange,
  options,
  label,
  placeholder = 'ابحث',
  empty = 'لا توجد نتيجة بهذا الاسم.',
  invalid,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  options: SelectOption[];
  label: string;
  placeholder?: string;
  empty?: string;
  invalid?: boolean;
  className?: string;
}) {
  const chosen = options.find((o) => o.value === value)?.label ?? '';
  const [query, setQuery] = useState(chosen);
  const [open, setOpen] = useState(false);

  useEffect(() => setQuery(chosen), [chosen]);

  const results = useMemo(() => {
    const q = query.trim();
    return q && q !== chosen ? options.filter((o) => o.label.includes(q)) : options;
  }, [query, chosen, options]);

  const anchor = useRef<HTMLDivElement>(null);

  // The list floats above the page (portal), so a card, a Collapse or the next card never covers or cuts it.
  return (
    <Popover open={open && results.length > 0} onOpenChange={(o) => !o && setOpen(false)}>
      <PopoverAnchor asChild>
        <div ref={anchor} className={cn('relative', className)}>
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#737373]" />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onFocus={(e) => {
              e.currentTarget.select();
              setOpen(true);
            }}
            onBlur={() =>
              setTimeout(() => {
                setOpen(false);
                setQuery(chosen);
              }, 120)
            }
            placeholder={placeholder}
            role="combobox"
            aria-expanded={open}
            aria-label={label}
            aria-invalid={invalid || undefined}
            className={cn(inputCls, invalid && 'border-rose-400')}
          />
          {open && query.trim() && results.length === 0 && <p className="mt-1.5 text-xs text-[#737373]">{empty}</p>}
        </div>
      </PopoverAnchor>
      <PopoverContent
        align="start"
        sideOffset={4}
        collisionPadding={12}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onInteractOutside={(e) => anchor.current?.contains(e.target as Node) && e.preventDefault()}
        className="w-[var(--radix-popover-trigger-width)] p-0 overflow-hidden shadow-lg"
      >
        <ul role="listbox" className="max-h-64 overflow-y-auto">
          {results.map((o) => (
            <li key={o.value} role="option" aria-selected={value === o.value}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(o.value);
                  setQuery(o.label);
                  setOpen(false);
                }}
                className={cn(
                  'motion-micro w-full flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-[#EAF7F0] cursor-pointer',
                  value === o.value && 'bg-[#EAF7F0]',
                )}
              >
                <span className="font-medium text-[#333333]">{o.label}</span>
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
