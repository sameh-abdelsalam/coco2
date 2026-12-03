import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, PackageX } from 'lucide-react';
import { cn } from 'cn';
import { useCollection } from '@/lib/collection';
import { productsStore } from '@/lib/products-store';
import { MoneyInput } from '@/components/shipping/ShippingPolicies';
import { DAMAGE_SOURCES, DAMAGE_STATUSES, damagedStore, saveDamaged, type DamageSource, type DamageStatus } from '@/lib/damaged-store';
import { Chips, FieldError, FormActions, integerDigits, scrollToFirstError, type FieldErrors, inputCls, RecordNotFound } from '@/components/common/form';
import { notify } from '@/lib/notify';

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
  const [errors, setErrors] = useState<FieldErrors>({});
  // A second tap while the first save is on its way would register the pieces twice.
  const [saving, setSaving] = useState(false);

  const product = products.find((p) => p.name === productName);
  const results = useMemo(() => {
    const q = query.trim();
    return q ? products.filter((p) => p.name.includes(q) || p.code.toLowerCase().includes(q.toLowerCase())).slice(0, 6) : [];
  }, [query, products]);

  if (editId && !existing) {
    return <RecordNotFound message="هذا السجل غير موجود. ربما حُذف." backLabel="العودة إلى التوالف" onBack={() => navigate('/damaged')} />;
  }

  const costOf = (name: string, v?: string) => {
    const p = products.find((x) => x.name === name);
    return (p?.variants.find((x) => x.name === v) ?? p?.variants[0])?.costPrice;
  };

  const handleSave = async () => {
    const list: FieldErrors = {};
    if (!productName.trim()) list.product ??= 'اختر المنتج أو اكتب اسمه.';
    if (!(Number(quantity) > 0)) list.quantity ??= 'اكتب الكمية التالفة.';
    setErrors(list);
    if (Object.keys(list).length) {
      scrollToFirstError();
      return;
    }
    const data = {
      productName: productName.trim(),
      variant: variant || undefined,
      quantity: Number(quantity),
      unitCost: unitCost ?? costOf(productName, variant) ?? 0,
      source,
      reason: reason.trim() || undefined,
      status,
    };
    setSaving(true);
    const error = await saveDamaged(existing?.id, data);
    setSaving(false);
    if (error) return void notify.error('تعذّر حفظ السجل', { description: error });
    notify.success(existing ? 'تم حفظ التعديلات' : 'تم تسجيل القطعة التالفة', { description: data.productName });
    navigate('/damaged');
  };

  const suggestedCost = costOf(productName, variant);

  return (
    <div className="space-y-3 pb-8">
      <section className="motion-enter relative z-20 bg-white rounded-surface border border-[#D4D4D4] shadow-xs p-4 sm:p-5 space-y-4">
        <header className="flex items-start gap-3">
          <span className="w-9 h-9 shrink-0 rounded-icon bg-[#000000] flex items-center justify-center">
            <PackageX className="w-4 h-4 text-[#1ED760]" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#000000]">القطعة التالفة</h2>
            <p className="text-xs text-[#000000] mt-0.5">اختر المنتج من المنتجات أو اكتب اسمه، ثم الكمية وتكلفة القطعة.</p>
          </div>
        </header>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5 relative">
            <span className="text-xs font-bold text-[#000000]">المنتج</span>
            <div className="relative">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#000000]" />
              <input
                value={query || productName}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setProductName(e.target.value);
                  setVariant('');
                }}
                placeholder="ابحث باسم المنتج أو كوده"
                className={cn(inputCls, 'pr-9', errors.product && '!border-[#000000]')}
              />
              {results.length > 0 && (
                <ul className="motion-enter absolute z-10 mt-1 w-full bg-white border border-[#D4D4D4] rounded-container shadow-lg overflow-hidden">
                  {results.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setProductName(p.name);
                          setVariant(p.variants[0]?.name ?? '');
                          setQuery('');
                        }}
                        className="motion-micro w-full flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-[#F2F2F2] cursor-pointer"
                      >
                        <span className="font-bold text-[#000000]">{p.name}</span>
                        <span className="font-mono text-[#000000]">{p.code}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <FieldError message={errors.product} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-[#000000]">الكمية</span>
            <input
              value={quantity}
              onChange={(e) => setQuantity(integerDigits(e.target.value))}
              inputMode="numeric"
              className={cn(inputCls, errors.quantity && '!border-[#000000]')}
            />
            <FieldError message={errors.quantity} />
          </label>
        </div>
        {product && product.variants.length > 1 && (
          <Chips label="المتغير" options={product.variants.map((v) => ({ id: v.name, label: v.name }))} value={variant} onChange={setVariant} />
        )}
        <label className="flex flex-col gap-1.5 max-w-xs">
          <span className="text-xs font-bold text-[#000000]">تكلفة القطعة</span>
          <MoneyInput value={unitCost} onChange={setUnitCost} label="تكلفة القطعة" placeholder={suggestedCost !== undefined ? String(suggestedCost) : '0'} />
          <span className="text-[11px] text-[#000000]">
            {suggestedCost !== undefined ? 'من سعر الشراء المسجّل للمنتج، ويمكنك تغييره.' : 'سعر الشراء غير مسجّل لهذا المنتج، فاكتبه هنا.'}
          </span>
        </label>
      </section>

      <section className="motion-enter bg-white rounded-surface border border-[#D4D4D4] shadow-xs p-4 sm:p-5 space-y-4">
        <Chips label="المصدر" options={DAMAGE_SOURCES} value={source} onChange={(v) => setSource(v as DamageSource)} />
        <label className="flex flex-col gap-1.5 max-w-2xl">
          <span className="text-xs font-bold text-[#000000]">السبب (اختياري)</span>
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثل: كسر أثناء التخزين" className={inputCls} />
        </label>
        <Chips label="ماذا حدث للقطع؟" options={DAMAGE_STATUSES} value={status} onChange={(v) => setStatus(v as DamageStatus)} />
      </section>

      <FormActions saveLabel={existing ? 'حفظ التعديلات' : 'تسجيل التالف'} saving={saving} onSave={() => void handleSave()} onCancel={() => navigate('/damaged')} />
    </div>
  );
};
