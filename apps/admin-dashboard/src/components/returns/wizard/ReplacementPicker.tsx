import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useCollection } from '@/lib/collection';
import { productsStore } from '@/lib/products-store';
import { formatMoney } from '@/lib/money';
import { smallInputCls } from '@/components/common/form';
import { cn } from 'cn';
import { FloatingList } from '@/components/common/FloatingList';

/** Searchable list of every product variant with its price and stock, to pick an exchange replacement. */
export function ReplacementPicker({ value, onPick }: { value: string; onPick: (p: { name: string; variant: string; price: number; stock: number }) => void }) {
  const [products] = useCollection(productsStore);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const options = useMemo(() => products.flatMap((p) => p.variants.map((v) => ({ key: v.id, name: p.name, variant: v.name, price: v.price, stock: v.stock }))), [products]);
  const q = query.trim();
  // With nothing typed, the other sizes and colors of the same product come first (review G-10:
  // an exchange is most often the same piece in another variant).
  const current = value.split(' - ')[0];
  const sameFirst = [...options.filter((o) => o.name === current), ...options.filter((o) => o.name !== current)];
  const results = (q ? options.filter((o) => `${o.name} ${o.variant}`.includes(q)) : sameFirst).slice(0, 12);
  return (
    <FloatingList
      open={open && results.length > 0}
      onClose={() => setOpen(false)}
      list={
        <ul className="max-h-56 overflow-y-auto">
          {results.map((o) => (
            <li key={o.key}>
              <button
                type="button"
                disabled={o.stock <= 0}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onPick({ name: o.name, variant: o.variant, price: o.price, stock: o.stock });
                  setOpen(false);
                }}
                className="motion-micro w-full flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-[var(--c-brand-soft)] cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span className="font-bold text-[var(--c-text)]">
                  {o.name} - {o.variant}
                </span>
                <span className={o.stock > 0 ? 'text-[var(--c-text-2)]' : 'text-rose-600'}>{o.stock > 0 ? `متاح ${o.stock}` : 'نفد'}</span>
                <span className="font-bold">{formatMoney(o.price)}</span>
              </button>
            </li>
          ))}
        </ul>
      }
    >
      <div className="relative flex-1">
        <Search className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--c-muted)]" />
        <input
          value={open ? query : value}
          onFocus={() => {
            setOpen(true);
            setQuery('');
          }}
          onBlur={() => window.setTimeout(() => setOpen(false), 150)}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ابحث عن القطعة البديلة"
          aria-label="ابحث عن القطعة البديلة"
          className={cn(smallInputCls, 'pr-8')}
        />
      </div>
    </FloatingList>
  );
}
