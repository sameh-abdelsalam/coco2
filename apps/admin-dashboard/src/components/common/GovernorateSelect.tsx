import { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { cn } from 'cn';
import { GOVERNORATES } from '@/lib/order-catalog';

const inputCls =
  'motion-micro h-10 w-full pr-9 pl-3 rounded-control border border-[#D4D4D4] bg-white text-sm text-[#000000] placeholder:text-[#000000] focus:outline-none focus:border-[#1ED760] focus:ring-1 focus:ring-[#1ED760]';

/**
 * Searchable governorate picker (same style as the product search): type to
 * filter, pick from the floating list. Prices are never shown here: the shipping step shows the
 * price the merchant set on the chosen shipping method.
 */
export function GovernorateSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [query, setQuery] = useState(value);
  const [open, setOpen] = useState(false);
  // The value this field cleared itself while typing: it must not wipe what is being typed.
  const cleared = useRef(false);

  // Follow outside changes (for example a known customer filling the form).
  useEffect(() => {
    if (cleared.current && value === '') {
      cleared.current = false;
      return;
    }
    cleared.current = false;
    setQuery(value);
  }, [value]);

  const results = useMemo(() => {
    const q = query.trim();
    return q && q !== value ? GOVERNORATES.filter((g) => g.name.includes(q)) : GOVERNORATES;
  }, [query, value]);

  return (
    <div className="relative">
      <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#000000]" />
      <input
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          if (value) {
            cleared.current = true;
            onChange('');
          }
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        placeholder="ابحث عن المحافظة"
        role="combobox"
        aria-expanded={open}
        aria-label="المحافظة"
        className={inputCls}
      />
      {open && results.length > 0 && (
        <ul role="listbox" className="motion-enter absolute z-10 mt-1 w-full max-h-64 overflow-y-auto bg-white border border-[#D4D4D4] rounded-container shadow-lg">
          {results.map((g) => (
            <li key={g.name} role="option" aria-selected={value === g.name}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(g.name);
                  setQuery(g.name);
                  setOpen(false);
                }}
                className={cn(
                  'motion-micro w-full flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-[#F2F2F2] cursor-pointer',
                  value === g.name && 'bg-[#F2F2F2]',
                )}
              >
                <span className="font-bold text-[#000000]">{g.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && query.trim() && results.length === 0 && <p className="mt-1.5 text-xs text-[#000000]">لا توجد محافظة بهذا الاسم.</p>}
    </div>
  );
}
