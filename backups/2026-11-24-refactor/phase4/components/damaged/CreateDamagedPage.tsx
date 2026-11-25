import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { cn } from 'cn';
import { useCollection } from '@/lib/collection';
import { productsStore } from '@/lib/products-store';
import { MoneyInput } from '@/components/shipping/ShippingPolicies';
import { DAMAGE_SOURCES, DAMAGE_STATUSES, damagedStore, type DamageSource, type DamageStatus } from '@/lib/damaged-store';

const inputCls =
  'motion-micro h-10 w-full px-3 rounded-control border border-[#C5CED9] bg-white text-sm text-[#17212F] placeholder:text-[#68778A] focus:outline-none focus:border-[#00A844] focus:ring-1 focus:ring-[#00A844]';

const Chips: React.FC<{ label: string; options: { id: string; label: string }[]; value: string; onChange: (id: string) => void }> = ({ label, options, value, onChange }) => (
  <div className="space-y-2">
    <span className="block text-xs font-bold text-[#526174]">{label}</span>
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            'motion-micro motion-press px-3 py-2 rounded-control text-xs font-bold border cursor-pointer',
            value === o.id ? 'bg-[#00A844] text-white border-transparent' : 'bg-white text-[#17212F] border-[#C5CED9] hover:bg-[#F1F4F7]',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  </div>
);

/** Register damaged goods by hand, or edit a record when `editId` is given. */
export const CreateDamagedPage: React.FC<{ editId?: string }> = ({ editId }) => {
  const navigate = useNavigate();
  const [products] = useCollection(productsStore);
  const existing = editId ? damagedStore.get(editId) : undefined;

  const [productName, setProductName] = useState(existing?.productName ?? '');
  const [variant, setVariant] = useState(existing?.variant ?? '');
  const [query, setQuery] = useState('');
  const [quantity, setQuantity] = useState(String(existing?.quantity ?? 1));
  const [unitCost, setUnitCost] = useState<number | undefined>(existing?.unitCost);
  const [source, setSource] = useState<DamageSource>(existing?.source ?? 'warehouse');
  const [reason, setReason] = useState(existing?.reason ?? '');
  const [status, setStatus] = useState<DamageStatus>(existing?.status ?? 'pending');
  const [errors, setErrors] = useState<string[]>([]);

  const product = products.find((p) => p.name === productName);
  const results = useMemo(() => {
    const q = query.trim();
    return q ? products.filter((p) => p.name.includes(q) || p.code.toLowerCase().includes(q.toLowerCase())).slice(0, 6) : [];
  }, [query, products]);

  if (editId && !existing) {
    return (
      <div className="bg-white rounded-surface border border-[#C5CED9] p-8 text-center space-y-3">
        <p className="text-sm font-bold text-[#17212F]">هذا السجل غير موجود. ربما حُذف.</p>
        <button type="button" onClick={() => navigate('/damaged')} className="px-4 py-2 bg-[#00A844] text-white font-bold rounded-control text-xs cursor-pointer">
          العودة إلى التوالف
        </button>
      </div>
    );
  }

  const costOf = (name: string, v?: string) => {
    const p = products.find((x) => x.name === name);
    return (p?.variants.find((x) => x.name === v) ?? p?.variants[0])?.costPrice;
  };

  const handleSave = () => {
    const list: string[] = [];
    if (!productName.trim()) list.push('اختر المنتج أو اكتب اسمه.');
    if (!(Number(quantity) > 0)) list.push('اكتب الكمية التالفة.');
    setErrors(list);
    if (list.length) return;
    const data = {
      productName: productName.trim(),
      variant: variant || undefined,
      quantity: Number(quantity),
      unitCost: unitCost ?? costOf(productName, variant) ?? 0,
      source,
      reason: reason.trim() || undefined,
      status,
    };
    if (existing) damagedStore.update(existing.id, data);
    else damagedStore.add({ id: `dm_${Date.now()}`, date: new Date().toISOString().slice(0, 10), ...data });
    navigate('/damaged');
  };

  const suggestedCost = costOf(productName, variant);

  return (
    <div className="space-y-3 pb-8">
      {errors.length > 0 && (
        <div role="alert" className="motion-enter rounded-container border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800 space-y-1">
          <p className="font-bold">أكمل البيانات التالية قبل الحفظ:</p>
          <ul className="list-disc pr-5 space-y-0.5">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}

      <section className="motion-enter relative z-20 bg-white rounded-surface border border-[#C5CED9] shadow-xs p-4 sm:p-5 space-y-4">
        <header>
          <h2 className="text-sm sm:text-base font-bold text-[#17212F]">القطعة التالفة</h2>
          <p className="text-xs text-[#526174] mt-0.5">اختر المنتج من المنتجات أو اكتب اسمه، ثم الكمية وتكلفة القطعة.</p>
        </header>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5 relative">
            <span className="text-xs font-bold text-[#526174]">المنتج</span>
            <div className="relative">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#68778A]" />
              <input
                value={query || productName}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setProductName(e.target.value);
                  setVariant('');
                }}
                placeholder="ابحث باسم المنتج أو كوده"
                className={cn(inputCls, 'pr-9')}
              />
              {results.length > 0 && (
                <ul className="motion-enter absolute z-10 mt-1 w-full bg-white border border-[#C5CED9] rounded-container shadow-lg overflow-hidden">
                  {results.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setProductName(p.name);
                          setVariant(p.variants[0]?.name ?? '');
                          setQuery('');
                        }}
                        className="motion-micro w-full flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-[#F1F4F7] cursor-pointer"
                      >
                        <span className="font-bold text-[#17212F]">{p.name}</span>
                        <span className="font-mono text-[#526174]">{p.code}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-[#526174]">الكمية</span>
            <input value={quantity} onChange={(e) => setQuantity(e.target.value.replace(/\D/g, ''))} inputMode="numeric" className={inputCls} />
          </label>
        </div>
        {product && product.variants.length > 1 && (
          <Chips label="المتغير" options={product.variants.map((v) => ({ id: v.name, label: v.name }))} value={variant} onChange={setVariant} />
        )}
        <label className="flex flex-col gap-1.5 max-w-xs">
          <span className="text-xs font-bold text-[#526174]">تكلفة القطعة</span>
          <MoneyInput value={unitCost} onChange={setUnitCost} label="تكلفة القطعة" placeholder={suggestedCost !== undefined ? String(suggestedCost) : '0'} />
          <span className="text-[11px] text-[#68778A]">{suggestedCost !== undefined ? 'من سعر الشراء المسجّل للمنتج، ويمكنك تغييره.' : 'سعر الشراء غير مسجّل لهذا المنتج، فاكتبه هنا.'}</span>
        </label>
      </section>

      <section className="motion-enter bg-white rounded-surface border border-[#C5CED9] shadow-xs p-4 sm:p-5 space-y-4">
        <Chips label="المصدر" options={DAMAGE_SOURCES} value={source} onChange={(v) => setSource(v as DamageSource)} />
        <label className="flex flex-col gap-1.5 max-w-2xl">
          <span className="text-xs font-bold text-[#526174]">السبب (اختياري)</span>
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثل: كسر أثناء التخزين" className={inputCls} />
        </label>
        <Chips label="ماذا حدث للقطع؟" options={DAMAGE_STATUSES} value={status} onChange={(v) => setStatus(v as DamageStatus)} />
      </section>

      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={() => navigate('/damaged')} className="motion-micro motion-press px-5 py-2.5 bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9] text-sm font-bold rounded-control cursor-pointer">
          إلغاء
        </button>
        <button type="button" onClick={handleSave} className="motion-micro motion-press px-6 py-2.5 bg-[#00A844] text-white hover:bg-[#008F3A] text-sm font-bold rounded-control cursor-pointer">
          {existing ? 'حفظ التعديلات' : 'تسجيل التالف'}
        </button>
      </div>
    </div>
  );
};
