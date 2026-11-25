import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { cn } from 'cn';
import { GOVERNORATES } from '@/lib/order-catalog';

const inputCls =
  'motion-micro h-10 w-full pr-9 pl-3 rounded-control border border-[#C5CED9] bg-white text-sm text-[#17212F] placeholder:text-[#68778A] focus:outline-none focus:border-[#00A844] focus:ring-1 focus:ring-[#00A844]';

const money = (n: number) => `${n.toLocaleString('en-US')} ج.م`;

/**
 * Searchable governorate picker (same style as the product search): type to
 * filter, pick from the floating list. The shipping price is shown next to each.
 */
export function GovernorateSelect({ value, onChange, showShipping = true }: { value: string; onChange: (v: string) => void; showShipping?: boolean }) {
  const [query, setQuery] = useState(value);
  const [open, setOpen] = useState(false);

  // Follow outside changes (for example a known customer filling the form).
  useEffect(() => setQuery(value), [value]);

  const results = useMemo(() => {
    const q = query.trim();
    return q && q !== value ? GOVERNORATES.filter((g) => g.name.includes(q)) : GOVERNORATES;
  }, [query, value]);

  return (
    <div className="relative">
      <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#68778A]" />
      <input
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          if (value) onChange('');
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
        <ul role="listbox" className="motion-enter absolute z-10 mt-1 w-full max-h-64 overflow-y-auto bg-white border border-[#C5CED9] rounded-container shadow-lg">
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
                  'motion-micro w-full flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-[#F1F4F7] cursor-pointer',
                  value === g.name && 'bg-[#E5F5EB]',
                )}
              >
                <span className="font-bold text-[#17212F]">{g.name}</span>
                {showShipping && <span className="text-[#526174]">شحن {money(g.shipping)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && query.trim() && results.length === 0 && <p className="mt-1.5 text-xs text-[#68778A]">لا توجد محافظة بهذا الاسم.</p>}
    </div>
  );
}
