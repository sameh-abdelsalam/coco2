import { SearchSelect } from '@/components/common/SearchSelect';
import { FloatingList } from '@/components/common/FloatingList';
import React, { useMemo, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Minus, Package, Plus, Search, ShoppingCart, Trash2 } from 'lucide-react';
import { cn } from 'cn';
import type { OrderItem } from '@/types';
import { Field, FieldError, inputCls, type FieldErrors } from '@/components/common/form';
import { VariantTag } from '@/components/data-table';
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

  // Every variant is its own result (owner, 2026-12-01): the right color and size are picked from the
  // search, never after adding. A product matches by its name or code, a variant by its name or SKU.
  const searchResults = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    if (!q) return [];
    const found: { productId: string; name: string; variant: string; sku: string; price: number; stock: number }[] = [];
    for (const p of catalog) {
      const productHit = p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q);
      for (const v of p.variants) {
        const sku = p.skus[v] ?? '';
        if (productHit || v.toLowerCase().includes(q) || sku.toLowerCase().includes(q))
          found.push({ productId: p.id, name: p.name, variant: v, sku, price: p.prices[v] ?? p.price, stock: p.stocks[v] ?? 0 });
      }
    }
    return found.slice(0, 12);
  }, [productQuery, catalog]);

  const addProduct = (productId: string, variant: string) => {
    const p = catalog.find((x) => x.id === productId);
    if (!p) return;
    // The same product and variant already in the order: one more piece on that line, never a second line.
    setLines((prev) =>
      prev.some((l) => l.productId === p.id && l.variant === variant)
        ? prev.map((l) => (l.productId === p.id && l.variant === variant ? { ...l, quantity: l.quantity + 1 } : l))
        : [...prev, { productId: p.id, name: p.name, variants: p.variants, variant, quantity: 1, unitPrice: p.prices[variant] ?? p.price, image: p.image }],
    );
    setProductQuery('');
  };

  const updateLine = (index: number, patch: Partial<CartLine>) => setLines((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));

  return (
    <Card icon={ShoppingCart} title="منتجات الطلب" description="اختر المنتجات وحدد الكمية لكل منتج.">
      <FloatingList
        open={searchResults.length > 0}
        onClose={() => setProductQuery('')}
        list={
          <ul className="max-h-80 overflow-y-auto">
            {searchResults.map((r) => (
              <li key={`${r.productId}:${r.variant}`}>
                <button
                  type="button"
                  onClick={() => addProduct(r.productId, r.variant)}
                  className="motion-micro w-full flex items-center justify-between gap-3 px-3 py-2 text-xs text-right hover:bg-[var(--c-brand-soft)] cursor-pointer"
                >
                  <span className="min-w-0 flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-[var(--c-text)]">{r.name}</span>
                    {r.variant !== 'أساسي' && <VariantTag name={r.variant} />}
                    {r.sku && (
                      <span dir="ltr" className="font-mono text-[11px] text-[var(--c-muted)]">
                        {r.sku}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 flex items-center gap-3">
                    <span className={r.stock > 0 ? 'text-[var(--c-text-2)]' : 'text-rose-700'}>{r.stock > 0 ? `المتاح ${r.stock}` : 'نفد'}</span>
                    <span className="font-bold text-[var(--c-text)]">{money(r.price)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        }
      >
        <div className="relative">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--c-muted)]" />
          <input
            value={productQuery}
            onChange={(e) => setProductQuery(e.target.value)}
            placeholder="ابحث باسم المنتج أو المتغير أو الكود"
            aria-label="ابحث باسم المنتج أو المتغير أو الكود"
            className={cn(inputCls, 'pr-9', errors.products && '!border-rose-400')}
          />
        </div>
      </FloatingList>
      {productQuery.trim() && searchResults.length === 0 && <p className="mt-1.5 text-xs text-[var(--c-muted)]">لا يوجد منتج أو متغير أو كود بهذا البحث.</p>}

      {lines.length === 0 ? (
        <p className="text-xs text-[var(--c-muted)] text-center py-3">لم تتم إضافة منتجات بعد.</p>
      ) : (
        <div className="space-y-2">
          {lines.map((l, i) => (
            <div
              key={i}
              className="grid grid-cols-[2.5rem_1fr] sm:grid-cols-[2.5rem_2fr_1fr_auto_auto_auto] gap-2 sm:gap-3 items-center p-2 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
            >
              <div className="w-10 h-10 rounded-icon bg-[var(--c-surface)] border border-[var(--c-line)] flex items-center justify-center" aria-hidden="true">
                <Package className="w-4 h-4 text-[var(--c-muted)]" />
              </div>
              <span className="text-xs font-bold text-[var(--c-text)]">{l.name}</span>
              <SearchSelect
                value={l.variant ?? ''}
                onChange={(variant) => {
                  const p = catalog.find((x) => x.id === l.productId);
                  const same = lines.findIndex((x, j) => j !== i && x.productId === l.productId && x.variant === variant);
                  // Switching to a variant that already has its line adds the pieces to it.
                  if (same >= 0) setLines((prev) => prev.map((x, j) => (j === same ? { ...x, quantity: x.quantity + l.quantity } : x)).filter((_, j) => j !== i));
                  else updateLine(i, { variant, unitPrice: p?.prices[variant] ?? l.unitPrice });
                }}
                options={l.variants.map((v) => ({ value: v, label: v }))}
                label="المتغير"
                className="col-span-2 sm:col-span-1"
              />
              <div className="inline-flex items-center gap-1" aria-label="الكمية">
                <button
                  type="button"
                  onClick={() => updateLine(i, { quantity: Math.max(1, l.quantity - 1) })}
                  aria-label="تقليل الكمية"
                  className="motion-micro w-8 h-8 rounded-icon border border-[var(--c-line-strong)] bg-[var(--c-surface)] flex items-center justify-center cursor-pointer hover:bg-[var(--c-brand-soft)]"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-8 text-center text-sm font-bold">{l.quantity}</span>
                <button
                  type="button"
                  onClick={() => updateLine(i, { quantity: l.quantity + 1 })}
                  aria-label="زيادة الكمية"
                  className="motion-micro w-8 h-8 rounded-icon border border-[var(--c-line-strong)] bg-[var(--c-surface)] flex items-center justify-center cursor-pointer hover:bg-[var(--c-brand-soft)]"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              <span className="text-xs font-bold text-[var(--c-brand)] whitespace-nowrap">{money(l.unitPrice * l.quantity)}</span>
              <button
                type="button"
                onClick={() => setLines((prev) => prev.filter((_, j) => j !== i))}
                aria-label={`حذف ${l.name}`}
                className="motion-micro w-8 h-8 rounded-icon border border-rose-300 bg-[var(--c-surface)] text-rose-700 flex items-center justify-center cursor-pointer hover:bg-rose-50"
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
    </Card>
  );
};
