import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { formatEGP } from '../../coco/money';
import { searchText } from '../../utils/search-text';
import { inputCls } from './checkout-ui';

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
  invalid?: boolean;
  onSelect: (name: string) => void;
}

/** A typed search with a floating list under it (governorates and areas with their shipping price). */
export const SearchSelect: React.FC<SearchSelectProps> = ({ id, value, options, placeholder, emptyText, invalid, onSelect }) => {
  const [search, setSearch] = useState(value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => setSearch(value), [value]);

  const typed = searchText(search.trim());
  const filtered = typed && typed !== searchText(value) ? options.filter((o) => searchText(o.name).includes(typed)) : options;

  const listId = `${id || 'search-select'}-list`;
  const select = (name: string) => {
    setSearch(name);
    setOpen(false);
    onSelect(name);
  };

  /** Leaving the field, by a tap or the keyboard: a name typed in full is chosen, anything else goes back to the saved one. */
  const leave = () => {
    const exact = typed ? options.find((o) => searchText(o.name) === typed) : undefined;
    if (exact && exact.name !== value) return select(exact.name);
    setOpen(false);
    setSearch(value);
  };

  return (
    <div className="relative" ref={ref}>
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && active >= 0 && filtered[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        aria-invalid={invalid}
        aria-describedby={invalid ? `${id}-error` : undefined}
        value={search}
        onFocus={() => setOpen(true)}
        onBlur={leave}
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
        className={`${inputCls} pr-3 pl-9`}
      />
      <ChevronDown
        className={`w-4 h-4 text-(--coco-muted) absolute left-3 top-1/2 -translate-y-1/2 cursor-pointer transition-transform ${open ? 'rotate-180' : ''}`}
        onMouseDown={(e) => e.preventDefault()} // the field keeps the focus, so it does not count as leaving
        onClick={() => {
          setOpen(!open);
          if (!open) ref.current?.querySelector('input')?.focus();
        }}
      />

      {open && (
        <div
          id={listId}
          role="listbox"
          onMouseDown={(e) => e.preventDefault()}
          className="absolute z-50 top-full right-0 left-0 mt-1.5 max-h-64 overflow-y-auto bg-(--coco-surface) border border-(--coco-line-strong) rounded-(--coco-radius) shadow-2xl divide-y divide-(--coco-line-soft) text-sm"
        >
          {filtered.length > 0 ? (
            filtered.map((o, i) => (
              <div
                key={o.name}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={value === o.name}
                onMouseEnter={() => setActive(i)}
                onClick={() => {
                  select(o.name);
                  const input = ref.current?.querySelector('input');
                  requestAnimationFrame(() => input?.blur()); // the phone's keyboard goes down
                }}
                className={`p-3 cursor-pointer flex items-center justify-between hover:bg-(--coco-accent)/10 hover:text-(--coco-accent) transition-colors ${
                  value === o.name || active === i ? 'bg-(--coco-accent)/15 text-(--coco-accent) font-medium' : 'text-(--coco-text-2)'
                }`}
              >
                <span>{o.name}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs text-(--coco-muted)">{o.price === 0 ? 'الشحن مجاني' : formatEGP(o.price)}</span>
                  {value === o.name && <Check className="w-4 h-4 text-(--coco-accent)" />}
                </div>
              </div>
            ))
          ) : (
            <div className="p-3 text-(--coco-muted) text-center text-sm">{emptyText}</div>
          )}
        </div>
      )}
    </div>
  );
};
