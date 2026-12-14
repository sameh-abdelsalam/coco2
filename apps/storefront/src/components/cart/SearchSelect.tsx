import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, MapPin } from 'lucide-react';
import { formatEGP } from '../../coco/money';
import { searchText } from '../../utils/search-text';

export interface SearchOption {
  name: string;
  price: number;
}

interface SearchSelectProps {
  /** Ties the input to its visible label (DeliveryStep). */
  id?: string;
  value: string;
  options: SearchOption[];
  placeholder: string;
  emptyText: string;
  onSelect: (name: string) => void;
}

/** A typed search with a floating list under it (governorates and areas with their shipping price). */
export const SearchSelect: React.FC<SearchSelectProps> = ({ id, value, options, placeholder, emptyText, onSelect }) => {
  const [search, setSearch] = useState(value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => setSearch(value), [value]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        setSearch(value);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [value]);

  const typed = searchText(search.trim());
  const filtered = typed && typed !== searchText(value) ? options.filter((o) => searchText(o.name).includes(typed)) : options;

  const listId = `${id || 'search-select'}-list`;
  const select = (name: string) => {
    setSearch(name);
    setOpen(false);
    onSelect(name);
  };

  return (
    <div className="relative" ref={ref}>
      <MapPin className="w-4 h-4 text-neutral-400 absolute right-3 top-1/2 -translate-y-1/2 z-10 pointer-events-none" />
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && active >= 0 && filtered[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        value={search}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
            setActive((a) => {
              const next = e.key === 'ArrowDown' ? a + 1 : a - 1;
              return Math.max(0, Math.min(filtered.length - 1, next));
            });
          } else if (e.key === 'Enter' && open && filtered[active]) {
            e.preventDefault();
            select(filtered[active].name);
          } else if (e.key === 'Escape') {
            setOpen(false);
            setSearch(value);
          }
        }}
        onChange={(e) => {
          setSearch(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        placeholder={placeholder}
        className="w-full pr-10 pl-9 py-2.5 rounded-xl bg-[#121214] border border-white/10 text-white text-xs sm:text-sm placeholder:text-neutral-500 focus:outline-none focus:border-[#d8f946]"
      />
      <ChevronDown
        className={`w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 cursor-pointer transition-transform ${open ? 'rotate-180' : ''}`}
        onClick={() => setOpen(!open)}
      />

      {open && (
        <div
          id={listId}
          role="listbox"
          className="absolute z-50 top-full right-0 left-0 mt-1.5 max-h-56 overflow-y-auto bg-[#171719] border border-white/15 rounded-xl shadow-2xl divide-y divide-white/5 text-xs"
        >
          {filtered.length > 0 ? (
            filtered.map((o, i) => (
              <div
                key={o.name}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={value === o.name}
                onMouseEnter={() => setActive(i)}
                onClick={() => select(o.name)}
                className={`p-3 cursor-pointer flex items-center justify-between hover:bg-[#d8f946]/10 hover:text-[#d8f946] transition-colors ${
                  value === o.name || active === i ? 'bg-[#d8f946]/15 text-[#d8f946] font-bold' : 'text-neutral-200'
                }`}
              >
                <span>{o.name}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] font-semibold text-[#d8f946]">{o.price === 0 ? 'الشحن مجاني' : formatEGP(o.price)}</span>
                  {value === o.name && <Check className="w-3.5 h-3.5 text-[#d8f946]" />}
                </div>
              </div>
            ))
          ) : (
            <div className="p-3 text-neutral-400 text-center text-xs">{emptyText}</div>
          )}
        </div>
      )}
    </div>
  );
};
