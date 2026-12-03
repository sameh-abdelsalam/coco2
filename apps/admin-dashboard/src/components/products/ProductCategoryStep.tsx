import { cn } from 'cn';
import { useCategories } from '@/lib/categories-store';
import { Field, FieldError, Step, inputCls } from '@/components/common/form';
import type { ProductForm } from './use-product-form';

/** Step 4 of the product form: pick a category from the categories store, or type a new one (typing clears the pick). */
export function ProductCategoryStep({ form, error }: { form: ProductForm; error?: string }) {
  const categories = useCategories();
  const { category, setCategory, customCategory, setCustomCategory } = form;
  return (
    <Step n={4} title="التصنيف" hint="يساعد عملاءك على إيجاد المنتج في متجرك.">
      <div role="radiogroup" aria-label="التصنيف" className="flex flex-wrap gap-1.5">
        {categories.map(({ id, name: c }) => {
          const active = !customCategory.trim() && category === c;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => {
                setCategory(c);
                setCustomCategory('');
              }}
              className={cn(
                'motion-micro motion-press px-3 py-2 rounded-control text-xs font-bold border cursor-pointer',
                active ? 'bg-[#1DB954] text-[#000000] border-transparent' : 'bg-white text-[#000000] border-[#D4D4D4] hover:bg-[#F2F2F2]',
              )}
            >
              {c}
            </button>
          );
        })}
      </div>
      <Field label="أو اكتب تصنيفًا جديدًا" className="max-w-sm">
        <input value={customCategory} onChange={(e) => setCustomCategory(e.target.value)} placeholder="مثل: ملابس رياضية" className={inputCls} />
      </Field>
      <FieldError message={error} />
    </Step>
  );
}
