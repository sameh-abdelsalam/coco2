import { Layers, Plus } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { Field, FieldError, addRowBtnCls, smallInputCls, type FieldErrors } from '@/components/common/form';
import { ImagePicker } from './ImagePicker';
import { PriceFields } from './PriceFields';
import { RemoveRowButton } from './RemoveRowButton';
import { autoMainSku, autoSubSku, mainStock, newMain, newSub, type MainVariantDraft } from './product-draft';
import type { ProductForm } from './use-product-form';

/** Step 3 of the product form: one price and stock, or main variants each holding sub-variants. */
export function ProductVariantsStep({ form, errors }: { form: ProductForm; errors: FieldErrors }) {
  const { hasVariants, setHasVariants, mains, setMains, single, setSingle } = form;
  return (
    <Card
      icon={Layers}
      title="المتغيرات"
      description="كل متغير، مثل اللون، له صورته وسعره ومخزونه. أضف تحته متغيرات فرعية، مثل المقاسات، فقط إذا كان له أكثر من نوع. الأكواد تُنشأ تلقائيًا ويمكنك تغييرها."
    >
      <Switch
        checked={hasVariants}
        onChange={setHasVariants}
        label="هذا المنتج له متغيرات"
        description="مثل الألوان والمقاسات (أسود / L، أبيض / M)."
        className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
      />

      {!hasVariants ? (
        <div className="motion-enter space-y-1.5">
          <div className="hidden sm:grid grid-cols-4 gap-2 text-[11px] font-bold text-[var(--c-text-2)] px-1">
            <span>سعر البيع</span>
            <span>قبل الخصم (اختياري)</span>
            <span>سعر الشراء (اختياري)</span>
            <span>المخزون</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <PriceFields value={single} onChange={(p) => setSingle((s) => ({ ...s, ...p }))} labelSuffix="للمنتج" />
          </div>
          <FieldError message={errors.price} />
          <FieldError message={errors.stock} />
        </div>
      ) : (
        <div className="motion-enter space-y-3">
          {mains.map((m, i) => (
            <MainVariantCard key={m.key} form={form} main={m} index={i} />
          ))}
          <FieldError message={errors.variants} />
          <button type="button" onClick={() => setMains((prev) => [...prev, newMain()])} className={addRowBtnCls}>
            <Plus className="w-3.5 h-3.5" />
            أضف متغيرًا
          </button>
        </div>
      )}
    </Card>
  );
}

/** One main variant: image, name and SKU on top, then its sub-variant rows. */
function MainVariantCard({ form, main: m, index: i }: { form: ProductForm; main: MainVariantDraft; index: number }) {
  const { code, mains, setMains, updateMain, updateSub } = form;
  // One row: the price and stock of the variant itself (one unnamed row) (owner,
  // 2026-12-01: a black shirt is just "أسود"). Names are asked for once there are several rows.
  const one = m.subs.length === 1 && !m.subs[0].name.trim();
  const cols = one ? 'lg:grid-cols-[1.5fr_1fr_1fr_1fr_1fr_2.25rem]' : 'lg:grid-cols-[1.5fr_1.5fr_1fr_1fr_1fr_1fr_2.25rem]';
  return (
    <div className="rounded-container border border-[var(--c-line)] overflow-hidden">
      <div className="flex flex-wrap items-end gap-2 p-3 bg-[var(--c-brand-soft)] border-b border-[var(--c-line)]">
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-bold text-[var(--c-text-2)]">الصورة</span>
          <ImagePicker
            src={m.image}
            onPick={(u) => updateMain(m.key, { image: u })}
            onClear={() => updateMain(m.key, { image: undefined })}
            label={`صورة المتغير ${i + 1}`}
            size="w-10 h-10"
          />
        </div>
        <Field label="المتغير" className="flex-1 min-w-[9rem]">
          <input value={m.name} onChange={(e) => updateMain(m.key, { name: e.target.value })} placeholder="أسود" className={smallInputCls} />
        </Field>
        <Field label="الكود (SKU)" className="flex-1 min-w-[9rem]">
          <input
            value={m.sku}
            onChange={(e) => updateMain(m.key, { sku: e.target.value.toUpperCase() })}
            placeholder={autoMainSku(code, i)}
            dir="ltr"
            className={cn(smallInputCls, 'text-right font-mono')}
          />
        </Field>
        <RemoveRowButton label={`حذف المتغير ${i + 1}`} onClick={() => setMains((prev) => prev.filter((x) => x.key !== m.key))} disabled={mains.length === 1} />
        <p className="basis-full text-[11px] text-[var(--c-text-2)]">
          {one ? 'سعر البيع والمخزون لهذا المتغير.' : 'سعر البيع والمخزون في المتغيرات الفرعية. إجمالي المخزون:'}{' '}
          {!one && <span className="font-bold text-[var(--c-text)]">{mainStock(m)}</span>}
        </p>
      </div>

      <div className="p-3 space-y-2">
        <div className={cn('hidden lg:grid gap-2 text-[11px] font-bold text-[var(--c-text-2)] px-1', cols)}>
          {!one && <span>المتغير الفرعي</span>}
          <span>الكود (SKU)</span>
          <span>سعر البيع</span>
          <span>قبل الخصم (اختياري)</span>
          <span>سعر الشراء (اختياري)</span>
          <span>المخزون</span>
          <span />
        </div>
        {m.subs.map((s, j) => (
          <div key={s.key} className={cn('motion-enter grid grid-cols-2 gap-2 items-center', cols)}>
            {!one && (
              <input
                value={s.name}
                onChange={(e) => updateSub(m.key, s.key, { name: e.target.value })}
                placeholder="L"
                aria-label={`المتغير الفرعي ${j + 1}`}
                className={smallInputCls}
              />
            )}
            <input
              value={s.sku}
              onChange={(e) => updateSub(m.key, s.key, { sku: e.target.value.toUpperCase() })}
              placeholder={autoSubSku(code, m, i, j)}
              dir="ltr"
              aria-label={`كود المتغير الفرعي ${j + 1}`}
              className={cn(smallInputCls, 'text-right font-mono')}
            />
            <PriceFields value={s} onChange={(p) => updateSub(m.key, s.key, p)} labelSuffix={`للمتغير الفرعي ${j + 1}`} />
            <RemoveRowButton
              label={`حذف المتغير الفرعي ${j + 1}`}
              onClick={() => updateMain(m.key, { subs: m.subs.filter((x) => x.key !== s.key) })}
              disabled={m.subs.length === 1}
            />
          </div>
        ))}
        <button type="button" onClick={() => updateMain(m.key, { subs: [...m.subs, newSub()] })} className={addRowBtnCls}>
          <Plus className="w-3.5 h-3.5" />
          أضف متغيرًا فرعيًا تحت{' '}
          <span className="text-[var(--c-text)] bg-[var(--c-surface)] px-1.5 py-0.5 rounded-badge border border-[var(--c-line)]">{m.name.trim() || `المتغير ${i + 1}`}</span>
        </button>
      </div>
    </div>
  );
}
