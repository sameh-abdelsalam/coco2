import React, { useMemo, useState } from 'react';
import { Card } from '@/components/ui/card';
import { useNavigate } from 'react-router-dom';
import { ClipboardList, PackageX, Search } from 'lucide-react';
import { cn } from 'cn';
import { useCollection } from '@/lib/collection';
import { productsStore } from '@/lib/products-store';
import { MoneyInput } from '@/components/shipping/ShippingPolicies';
import { DAMAGE_SOURCES, DAMAGE_STATUSES, damagedStore, saveDamaged, type DamageSource, type DamageStatus } from '@/lib/damaged-store';
import { Chips, FieldError, FormActions, integerDigits, scrollToFirstError, type FieldErrors, inputCls, RecordNotFound } from '@/components/common/form';
import { notify } from '@/lib/notify';
import { FloatingList } from '@/components/common/FloatingList';

export const damagedUnitCost = (typed: number | undefined, suggested: number | undefined) => typed ?? suggested ?? 0;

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
    if (saving) return;
    const list: FieldErrors = {};
    if (!productName.trim()) list.product ??= 'اختر المنتج أو اكتب اسمه.';
    if (!(Number(quantity) > 0)) list.quantity ??= 'اكتب الكمية التالفة.';
    // Without a cost the loss reads as zero and profit is overstated; the field says to type it.
    if (!(damagedUnitCost(unitCost, costOf(productName, variant)) > 0)) list.unitCost ??= 'اكتب تكلفة القطعة، فبها تُحسب الخسارة.';
    setErrors(list);
    if (Object.keys(list).length) {
      scrollToFirstError();
      return;
    }
    const data = {
      productName: productName.trim(),
      variant: variant || undefined,
      quantity: Number(quantity),
      unitCost: damagedUnitCost(unitCost, costOf(productName, variant)),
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
      <Card icon={PackageX} title="القطعة التالفة" description="اختر المنتج من المنتجات أو اكتب اسمه، ثم الكمية وتكلفة القطعة.">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-[var(--c-text-2)]">المنتج</span>
            <FloatingList
              open={results.length > 0}
              onClose={() => setQuery('')}
              list={
                <ul>
                  {results.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setProductName(p.name);
                          setVariant(p.variants[0]?.name ?? '');
                          setQuery('');
                        }}
                        className="motion-micro w-full flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-[var(--c-brand-soft)] cursor-pointer"
                      >
                        <span className="font-bold text-[var(--c-text)]">{p.name}</span>
                        <span className="font-mono text-[var(--c-text-2)]">{p.code}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              }
            >
              <div className="relative">
                <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--c-muted)]" />
                <input
                  value={query || productName}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setProductName(e.target.value);
                    setVariant('');
                  }}
                  placeholder="ابحث باسم المنتج أو كوده"
                  className={cn(inputCls, 'pr-9', errors.product && '!border-rose-400')}
                />
              </div>
            </FloatingList>
            <FieldError message={errors.product} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-[var(--c-text-2)]">الكمية</span>
            <input
              value={quantity}
              onChange={(e) => setQuantity(integerDigits(e.target.value))}
              inputMode="numeric"
              className={cn(inputCls, errors.quantity && '!border-rose-400')}
            />
            <FieldError message={errors.quantity} />
          </label>
        </div>
        {product && product.variants.length > 1 && (
          <Chips label="المتغير" options={product.variants.map((v) => ({ id: v.name, label: v.name }))} value={variant} onChange={setVariant} />
        )}
        <label className="flex flex-col gap-1.5 max-w-xs">
          <span className="text-xs font-bold text-[var(--c-text-2)]">تكلفة القطعة</span>
          <MoneyInput value={unitCost} onChange={setUnitCost} label="تكلفة القطعة" placeholder={suggestedCost !== undefined ? String(suggestedCost) : '0'} />
          <span className="text-[11px] text-[var(--c-muted)]">
            {suggestedCost !== undefined ? 'من سعر الشراء المسجّل للمنتج، ويمكنك تغييره.' : 'تُحسب بها الخسارة، وتظهر وحدها إذا كان سعر شراء المنتج مسجّلًا.'}
          </span>
          <FieldError message={errors.unitCost} />
        </label>
      </Card>

      <Card icon={ClipboardList} title="سبب التلف وما حدث للقطع" description="اختر من أين جاء التالف، واكتب السبب إن أردت، وحدد ما حدث للقطع." bodyClassName="p-4 sm:p-5 space-y-4">
        <Chips label="المصدر" options={DAMAGE_SOURCES} value={source} onChange={(v) => setSource(v as DamageSource)} />
        <label className="flex flex-col gap-1.5 max-w-2xl">
          <span className="text-xs font-bold text-[var(--c-text-2)]">السبب (اختياري)</span>
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثل: كسر أثناء التخزين" className={inputCls} />
        </label>
        <Chips label="ماذا حدث للقطع؟" options={DAMAGE_STATUSES} value={status} onChange={(v) => setStatus(v as DamageStatus)} />
      </Card>

      <FormActions saveLabel={existing ? 'حفظ التعديلات' : 'تسجيل التالف'} saving={saving} onSave={() => void handleSave()} onCancel={() => navigate('/damaged')} />
    </div>
  );
};
