import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { cn } from 'cn';
import { FloatingList } from '@/components/common/FloatingList';
import { latinDigits } from '@/lib/csv';

const inputCls =
  'motion-micro h-10 w-full pr-9 pl-3 rounded-control border border-[var(--c-line)] bg-[var(--c-surface)] text-sm text-[var(--c-text)] placeholder:text-[var(--c-muted)] focus:outline-none focus:border-[var(--c-brand)] focus:ring-1 focus:ring-[var(--c-brand)]';

export interface SelectOption {
  value: string;
  label: string;
}

/** Search text as a merchant types it: ة/ه, ي/ى, hamzas, diacritics and Arabic digits all match. */
const normalize = (s: string) =>
  latinDigits(s)
    .toLowerCase()
    .replace(/[ً-ٰٟ\u0640]/g, '')
    .replace(/[إأآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .trim();

/**
 * The one picker of the dashboard (never a native select): type to filter, pick from the floating
 * list with the mouse or the arrow keys. onChange fires only on a pick; text left unpicked goes
 * back to the chosen option. A chosen value missing from the options (a stopped code, a deleted
 * record) is still shown as itself, never as an empty box that would silently keep it.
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
  const chosen = options.find((o) => o.value === value)?.label ?? value;
  const [query, setQuery] = useState(chosen);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const blurTimer = useRef<number | undefined>(undefined);
  const listId = useId();
  useEffect(() => () => window.clearTimeout(blurTimer.current), []);
  useEffect(() => setQuery(chosen), [chosen]);

  const results = useMemo(() => {
    const q = normalize(query);
    return q && q !== normalize(chosen) ? options.filter((o) => normalize(o.label).includes(q)) : options;
  }, [query, chosen, options]);
  useEffect(() => setActive(0), [results]);
  // Keyboard movement keeps the active option visible inside the scrolling list.
  useEffect(() => {
    if (open) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open, listId]);

  const pick = (o: SelectOption) => {
    window.clearTimeout(blurTimer.current);
    onChange(o.value);
    setQuery(o.label);
    setOpen(false);
  };

  const list = (
    <ul role="listbox" id={listId} aria-label={label} className="max-h-64 overflow-y-auto">
      {results.map((o, i) => (
        <li
          key={`${o.value}-${i}`}
          id={`${listId}-${i}`}
          role="option"
          aria-selected={value === o.value}
          onMouseDown={(e) => e.preventDefault()}
          onMouseEnter={() => setActive(i)}
          onClick={() => pick(o)}
          className={cn(
            'motion-micro w-full flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-[var(--c-brand-soft)] cursor-pointer',
            (value === o.value || i === active) && 'bg-[var(--c-brand-soft)]',
          )}
        >
          <span className="font-medium text-[var(--c-text)]">{o.label}</span>
        </li>
      ))}
    </ul>
  );

  return (
    <FloatingList open={open && results.length > 0} onClose={() => setOpen(false)} list={list}>
      <div className={cn('relative', className)}>
        <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--c-muted)]" />
        <input
          value={query}
          onChange={(e) => {
            window.clearTimeout(blurTimer.current);
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            window.clearTimeout(blurTimer.current);
            setOpen(true);
          }}
          onBlur={() => {
            blurTimer.current = window.setTimeout(() => {
              setOpen(false);
              setQuery(chosen);
            }, 120);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              setOpen(true);
              setActive((a) => Math.min(Math.max(a + (e.key === 'ArrowDown' ? 1 : -1), 0), Math.max(results.length - 1, 0)));
            } else if (e.key === 'Enter' && open && results[active]) {
              e.preventDefault();
              pick(results[active]);
            } else if (e.key === 'Escape' && open) {
              e.preventDefault();
              setOpen(false);
              setQuery(chosen);
            }
          }}
          placeholder={placeholder}
          role="combobox"
          aria-expanded={open && results.length > 0}
          aria-controls={listId}
          aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
          aria-autocomplete="list"
          aria-label={label}
          aria-invalid={invalid || undefined}
          className={cn(inputCls, invalid && 'border-rose-400')}
        />
        {open && results.length === 0 && <p className="mt-1.5 text-xs text-[var(--c-muted)]">{empty}</p>}
      </div>
    </FloatingList>
  );
}
