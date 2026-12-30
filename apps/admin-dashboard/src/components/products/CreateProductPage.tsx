import React, { useState } from 'react';
import { Card } from '@/components/ui/card';
import { useNavigate } from 'react-router-dom';
import { Eye, Package, RefreshCw, Ruler } from 'lucide-react';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { generateProductCode } from '@/lib/products-data';
import { Field, FormActions, scrollToFirstError, type FieldErrors, RecordNotFound, UnitInput, inputCls, textareaCls } from '@/components/common/form';
import { useProductForm } from './use-product-form';
import { ProductImagesStep } from './ProductImagesStep';
import { ProductVariantsStep } from './ProductVariantsStep';
import { ProductStorePageStep } from './ProductStorePageStep';
import { ProductSeoStep } from './ProductSeoStep';
import { StockMovementsStep } from './StockMovementsStep';
import { ProductCategoryStep } from './ProductCategoryStep';
import { notify } from '@/lib/notify';
import { imagesUploading } from '@/hooks/use-image-upload';

/** Add a product, or edit one when `editId` is given. */
export const CreateProductPage: React.FC<{ editId?: string }> = ({ editId }) => {
  const navigate = useNavigate();
  const form = useProductForm(editId);
  const [errors, setErrors] = useState<FieldErrors>({});
  const { dims, setDims, published } = form;

  // A second press while the first save runs would create the product twice.
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (saving) return;
    if (imagesUploading()) return void notify.warning('انتظر حتى يكتمل رفع الصور', { description: 'ثم احفظ المنتج، حتى لا تضيع صورة منها.' });
    setSaving(true);
    const result = await form
      .save()
      .catch(() => null)
      .finally(() => setSaving(false));
    if (!result) return void notify.error('تعذّر حفظ المنتج', { description: 'حاول مرة أخرى.' });
    const { errors: list, failed } = result;
    setErrors(list);
    if (failed) return void notify.error('تعذّر حفظ المنتج', { description: failed });
    if (Object.keys(list).length) {
      scrollToFirstError();
      return;
    }
    notify.success('تم حفظ المنتج');
    navigate('/products');
  };

  if (editId && !form.existing) {
    return <RecordNotFound message="هذا المنتج غير موجود. ربما حُذف." backLabel="العودة إلى المنتجات" onBack={() => navigate('/products')} />;
  }

  return (
    <div className="space-y-3 pb-8">
      <Card icon={Package} title="بيانات المنتج" description="الاسم والكود والوصف.">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field error={errors.name} label="اسم المنتج">
            <input value={form.name} onChange={(e) => form.setName(e.target.value)} placeholder="مثال: قميص قطن أكسفورد" className={inputCls} />
          </Field>
          <Field error={errors.code} label="كود المنتج (SKU)" hint="يُنشأ تلقائيًا، ويمكنك كتابة الكود الخاص بك بدلًا منه.">
            <div className="flex gap-2">
              <input value={form.code} onChange={(e) => form.setCode(e.target.value.toUpperCase())} dir="ltr" className={cn(inputCls, 'text-right font-mono')} />
              <button
                type="button"
                onClick={() => form.setCode(generateProductCode())}
                className="motion-micro motion-press shrink-0 inline-flex items-center gap-1.5 px-3 rounded-control border border-[var(--c-line-strong)] bg-[var(--c-surface)] text-xs font-bold text-[var(--c-text)] hover:bg-[var(--c-brand-soft)] cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                كود جديد
              </button>
            </div>
          </Field>
        </div>
        <Field label="الوصف (اختياري)">
          <textarea value={form.description} onChange={(e) => form.setDescription(e.target.value)} rows={3} className={textareaCls} />
        </Field>
      </Card>

      <ProductImagesStep images={form.images} setImages={form.setImages} />

      <ProductVariantsStep form={form} errors={errors} />

      <ProductStorePageStep form={form} />
      <ProductSeoStep form={form} />
      {editId && <StockMovementsStep productId={editId} />}

      <Card icon={Ruler} title="الوزن والمقاسات" description="اختياري. يساعد شركات الشحن على حساب التكلفة بدقة.">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Field label="الوزن">
            <UnitInput compact value={dims.weight} onChange={(v) => setDims((d) => ({ ...d, weight: v }))} unit="جرام" label="الوزن" integer />
          </Field>
          <Field label="الطول">
            <UnitInput compact value={dims.length} onChange={(v) => setDims((d) => ({ ...d, length: v }))} unit="سم" label="الطول" />
          </Field>
          <Field label="العرض">
            <UnitInput compact value={dims.width} onChange={(v) => setDims((d) => ({ ...d, width: v }))} unit="سم" label="العرض" />
          </Field>
          <Field label="الارتفاع">
            <UnitInput compact value={dims.height} onChange={(v) => setDims((d) => ({ ...d, height: v }))} unit="سم" label="الارتفاع" />
          </Field>
        </div>
      </Card>

      <ProductCategoryStep form={form} error={errors.category} />

      <Card icon={Eye} title="حالة النشر" description="المسودة لا تظهر في متجرك حتى تنشرها.">
        <Switch
          checked={published}
          onChange={form.setPublished}
          label={published ? 'منشور' : 'مسودة'}
          description={published ? 'سيظهر المنتج في متجرك بعد الحفظ مباشرة.' : 'سيُحفظ المنتج ولن يظهر في متجرك حتى تنشره.'}
          className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
        />
      </Card>

      <FormActions saveLabel={editId ? 'حفظ التعديلات' : published ? 'حفظ ونشر المنتج' : 'حفظ كمسودة'} onSave={handleSave} saving={saving} onCancel={() => navigate('/products')} />
    </div>
  );
};
