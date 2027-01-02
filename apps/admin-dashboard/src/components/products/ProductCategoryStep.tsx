import { cn } from 'cn';
import { FolderTree } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useCategories } from '@/lib/categories-store';
import { Field, FieldError, inputCls } from '@/components/common/form';
import type { ProductForm } from './use-product-form';

/** Step 4 of the product form: pick a category from the categories store, or type a new one (typing clears the pick). */
export function ProductCategoryStep({ form, error }: { form: ProductForm; error?: string }) {
  const categories = useCategories();
  const { category, setCategory, customCategory, setCustomCategory } = form;
  return (
    <Card icon={FolderTree} title="التصنيف" description="يساعد عملاءك على إيجاد المنتج في متجرك.">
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
                active
                  ? 'bg-[var(--c-brand)] text-[var(--c-on-brand)] border-transparent'
                  : 'bg-[var(--c-surface)] text-[var(--c-text)] border-[var(--c-line)] hover:bg-[var(--c-brand-soft)]',
              )}
            >
              {c}
            </button>
          );
        })}
      </div>
      <Field label={categories.length ? 'أو اكتب تصنيفًا جديدًا' : 'اكتب تصنيفًا جديدًا'} className="max-w-sm">
        <input value={customCategory} onChange={(e) => setCustomCategory(e.target.value)} placeholder="مثل: ملابس رياضية" className={inputCls} />
      </Field>
      <FieldError message={error} />
    </Card>
  );
}
