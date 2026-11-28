import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useCollection } from '@/lib/collection';
import { productsStore } from '@/lib/products-store';
import { formatMoney } from '@/lib/money';
import { smallInputCls } from '@/components/common/form';
import { cn } from 'cn';

/** Searchable list of every product variant with its price and stock, to pick an exchange replacement. */
export function ReplacementPicker({ value, onPick }: { value: string; onPick: (p: { name: string; variant: string; price: number }) => void }) {
  const [products] = useCollection(productsStore);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const options = useMemo(
    () => products.flatMap((p) => p.variants.map((v) => ({ key: v.id, name: p.name, variant: v.name, price: v.price, stock: v.stock }))),
    [products],
  );
  const q = query.trim();
  const results = (q ? options.filter((o) => `${o.name} ${o.variant}`.includes(q)) : options).slice(0, 8);
  return (
    <div className="relative flex-1">
      <Search className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#737373]" />
      <input
        value={open ? query : value}
        onFocus={() => {
          setOpen(true);
          setQuery('');
        }}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="ابحث عن القطعة البديلة"
        className={cn(smallInputCls, 'pr-8')}
      />
      {open && results.length > 0 && (
        <ul className="motion-overlay absolute z-20 mt-1 w-full max-h-56 overflow-y-auto bg-white border border-[#E6E6E6] rounded-container shadow-lg">
          {results.map((o) => (
            <li key={o.key}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onPick({ name: o.name, variant: o.variant, price: o.price });
                  setOpen(false);
                }}
                className="motion-micro w-full flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-[#EAEFFF] cursor-pointer"
              >
                <span className="font-bold text-[#333333]">
                  {o.name} - {o.variant}
                </span>
                <span className={o.stock > 0 ? 'text-[#555555]' : 'text-rose-600'}>{o.stock > 0 ? `متاح ${o.stock}` : 'نفد'}</span>
                <span className="font-bold">{formatMoney(o.price)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
