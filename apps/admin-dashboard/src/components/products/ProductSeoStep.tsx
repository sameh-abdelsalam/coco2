import { Field, inputCls, textareaCls } from '@/components/common/form';
import { Search } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useCollection } from '@/lib/collection';
import { settingsStore } from '@/lib/settings-store';
import type { ProductForm } from './use-product-form';

/** Google cuts longer titles and descriptions in its results. */
const TITLE_MAX = 60;
const DESCRIPTION_MAX = 160;

const counter = (n: number, max: number) => (n > max ? `${n} من ${max} حرفًا: أطول مما يعرضه جوجل كاملًا` : `${n} من ${max} حرفًا`);

/**
 * How the product appears in Google (owner, 2026-11-29): its own title and description, with a
 * preview of the search result. Empty fields use the product name and the short description, so a
 * merchant who writes nothing still gets a correct result.
 */
export function ProductSeoStep({ form }: { form: ProductForm }) {
  const [settings] = useCollection(settingsStore);
  const store = settings[0]?.store.name || 'متجرك';
  const title = form.seoTitle.trim() || form.name.trim() || 'اسم المنتج';
  const description = form.seoDescription.trim() || form.shortDescription.trim() || form.description.trim().slice(0, DESCRIPTION_MAX) || 'وصف المنتج يظهر هنا.';
  return (
    <Card icon={Search} title="الظهور في جوجل" description="اختياري. عنوان ووصف يظهران في نتائج البحث، وإذا تُركا فارغين يُستخدم اسم المنتج ووصفه المختصر.">
      <Field label="عنوان المنتج في جوجل" hint={counter(form.seoTitle.length, TITLE_MAX)}>
        <input
          value={form.seoTitle}
          onChange={(e) => form.setSeoTitle(e.target.value)}
          maxLength={120}
          placeholder={form.name || 'مثل: ساعة رجالي جلد طبيعي ضد الماء'}
          className={inputCls}
        />
      </Field>
      <Field label="وصف المنتج في جوجل" hint={counter(form.seoDescription.length, DESCRIPTION_MAX)}>
        <textarea
          value={form.seoDescription}
          onChange={(e) => form.setSeoDescription(e.target.value)}
          rows={2}
          maxLength={320}
          placeholder="جملة أو جملتان تشجعان العميل على فتح المنتج، مع أهم ميزة والسعر أو الشحن."
          className={textareaCls}
        />
      </Field>
      <div className="rounded-container border border-[var(--c-line)] bg-[var(--c-surface)] p-3 space-y-0.5" aria-label="معاينة نتيجة البحث">
        <span className="block text-[11px] text-[var(--c-text-2)]">{store}</span>
        <span className="block text-sm text-[var(--c-wa-link)] truncate">
          {title} | {store}
        </span>
        <span className="block text-xs text-[var(--c-text-2)] line-clamp-2">{description}</span>
      </div>
    </Card>
  );
}
