import React, { useMemo, useState } from 'react';
import { Minus, Package, Plus, Search, Trash2 } from 'lucide-react';
import { cn } from 'cn';
import type { OrderItem } from '@/types';
import { Field, FieldError, Step, inputCls, type FieldErrors } from '@/components/common/form';
import type { toCatalog } from '@/lib/order-catalog';
import { formatMoney } from '@/lib/money';

/** Amounts are shown rounded to whole pounds. */
const money = (n: number) => formatMoney(Math.round(n));

/** One product line of the order, with the variants it can switch to. */
export interface CartLine extends OrderItem {
  productId: string;
  variants: string[];
}

type Props = {
  catalog: ReturnType<typeof toCatalog>;
  lines: CartLine[];
  setLines: React.Dispatch<React.SetStateAction<CartLine[]>>;
  notes: string;
  setNotes: (v: string) => void;
  errors: FieldErrors;
};

/** Step 2: search and add products, variant and quantity per line, and the order notes. */
export const OrderProductsStep: React.FC<Props> = ({ catalog, lines, setLines, notes, setNotes, errors }) => {
  const [productQuery, setProductQuery] = useState('');

  const searchResults = useMemo(() => {
    const q = productQuery.trim();
    if (!q) return [];
    return catalog.filter((p) => p.name.includes(q)).slice(0, 6);
  }, [productQuery, catalog]);

  const addProduct = (productId: string) => {
    const p = catalog.find((x) => x.id === productId);
    if (!p) return;
    setLines((prev) => [
      ...prev,
      { productId: p.id, name: p.name, variants: p.variants, variant: p.variants[0], quantity: 1, unitPrice: p.prices[p.variants[0]] ?? p.price, image: p.image },
    ]);
    setProductQuery('');
  };

  const updateLine = (index: number, patch: Partial<CartLine>) =>
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));

  return (
    <Step n={2} className="z-20" title="منتجات الطلب" hint="اختر المنتجات وحدد الكمية لكل منتج.">
      <div className="relative">
        <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#737373]" />
        <input
          value={productQuery}
          onChange={(e) => setProductQuery(e.target.value)}
          placeholder="ابحث عن منتج لإضافته"
          className={cn(inputCls, 'pr-9', errors.products && '!border-rose-400')}
        />
        {searchResults.length > 0 && (
          <ul className="motion-enter absolute z-10 mt-1 w-full bg-white border border-[#C8C8C8] rounded-container shadow-lg overflow-hidden">
            {searchResults.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => addProduct(p.id)}
                  className="motion-micro w-full flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-[#EAF7F0] cursor-pointer"
                >
                  <span className="font-bold text-[#333333]">{p.name}</span>
                  <span className="text-[#555555]">{money(p.price)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {productQuery.trim() && searchResults.length === 0 && (
          <p className="mt-1.5 text-xs text-[#737373]">لا يوجد منتج بهذا الاسم.</p>
        )}
      </div>

      {lines.length === 0 ? (
        <p className="text-xs text-[#737373] text-center py-3">لم تتم إضافة منتجات بعد.</p>
      ) : (
        <div className="space-y-2">
          {lines.map((l, i) => (
            <div key={i} className="grid grid-cols-[2.5rem_1fr] sm:grid-cols-[2.5rem_2fr_1fr_auto_auto_auto] gap-2 sm:gap-3 items-center p-2 rounded-container bg-[#F4FBF7] border border-[#C8C8C8]">
              <div className="w-10 h-10 rounded-icon bg-white border border-[#C8C8C8] flex items-center justify-center" aria-hidden="true">
                <Package className="w-4 h-4 text-[#737373]" />
              </div>
              <span className="text-xs font-bold text-[#333333]">{l.name}</span>
              <select
                value={l.variant}
                onChange={(e) => {
                  const p = catalog.find((x) => x.id === l.productId);
                  updateLine(i, { variant: e.target.value, unitPrice: p?.prices[e.target.value] ?? l.unitPrice });
                }}
                aria-label="المتغير"
                className={cn(inputCls, 'h-9 text-xs cursor-pointer col-span-2 sm:col-span-1')}
              >
                {l.variants.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <div className="inline-flex items-center gap-1" aria-label="الكمية">
                <button
                  type="button"
                  onClick={() => updateLine(i, { quantity: Math.max(1, l.quantity - 1) })}
                  aria-label="تقليل الكمية"
                  className="motion-micro w-8 h-8 rounded-icon border border-[#A8A8A8] bg-white flex items-center justify-center cursor-pointer hover:bg-[#EAF7F0]"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-8 text-center text-sm font-bold">{l.quantity}</span>
                <button
                  type="button"
                  onClick={() => updateLine(i, { quantity: l.quantity + 1 })}
                  aria-label="زيادة الكمية"
                  className="motion-micro w-8 h-8 rounded-icon border border-[#A8A8A8] bg-white flex items-center justify-center cursor-pointer hover:bg-[#EAF7F0]"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              <span className="text-xs font-bold text-[#0B5E3B] whitespace-nowrap">{money(l.unitPrice * l.quantity)}</span>
              <button
                type="button"
                onClick={() => setLines((prev) => prev.filter((_, j) => j !== i))}
                aria-label={`حذف ${l.name}`}
                className="motion-micro w-8 h-8 rounded-icon border border-rose-300 bg-white text-rose-700 flex items-center justify-center cursor-pointer hover:bg-rose-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
      <FieldError message={errors.products} />
      <Field label="ملاحظات الطلب">
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          placeholder="مثل: تغليف هدية، أو الاتصال قبل التوصيل"
          className={cn(inputCls, 'h-auto py-2 resize-y leading-relaxed')}
        />
      </Field>
    </Step>
  );
};
