import React from 'react';
import { Card } from '@/components/ui/card';
import { Award, Clock, Leaf, Plus, ShieldCheck, Sparkles, Star, Store, Truck, type LucideIcon } from 'lucide-react';
import { cn } from 'cn';
import { Field, addRowBtnCls, inputCls, smallInputCls, textareaCls } from '@/components/common/form';
import { RemoveRowButton } from './RemoveRowButton';
import type { ProductForm } from './use-product-form';

/** Icons a merchant can pick for a product feature (the id is what gets saved). */
const FEATURE_ICONS: { id: string; icon: LucideIcon; label: string }[] = [
  { id: 'sparkles', icon: Sparkles, label: 'جودة' },
  { id: 'shield', icon: ShieldCheck, label: 'ضمان' },
  { id: 'truck', icon: Truck, label: 'شحن' },
  { id: 'leaf', icon: Leaf, label: 'طبيعي' },
  { id: 'award', icon: Award, label: 'تميّز' },
  { id: 'clock', icon: Clock, label: 'سرعة' },
  { id: 'star', icon: Star, label: 'تقييم' },
];

/** A titled list of editable rows with an add button under it. */
function ListSection({ title, hint, addLabel, onAdd, children }: { title: string; hint: string; addLabel: string; onAdd: () => void; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <div>
        <span className="block text-xs font-bold text-[var(--c-text-2)]">{title}</span>
        <span className="block text-[11px] text-[var(--c-muted)]">{hint}</span>
      </div>
      {children}
      <button type="button" onClick={onAdd} className={addRowBtnCls}>
        <Plus className="w-3.5 h-3.5" />
        {addLabel}
      </button>
    </div>
  );
}

/** Optional store page content: subtitle, keywords, short description, features, reasons, FAQ and policies. Empty parts are not shown in the store. */
export function ProductStorePageStep({ form }: { form: ProductForm }) {
  const { features, reasons, faq } = form;
  return (
    <Card icon={Store} title="صفحة المنتج في المتجر" description="اختياري. ما تكتبه هنا يظهر لعميلك تحت السعر، وما تتركه فارغًا لا يظهر.">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="سطر تحت الاسم">
          <input value={form.subtitle} onChange={(e) => form.setSubtitle(e.target.value)} className={inputCls} />
        </Field>
        <Field label="كلمات البحث" hint="افصل بينها بفاصلة. يجد العميل المنتج عندما يبحث بأي كلمة منها.">
          <input value={form.keywords} onChange={(e) => form.setKeywords(e.target.value)} placeholder="مثال: قميص، قطن، رجالي" className={inputCls} />
        </Field>
      </div>
      <Field label="وصف مختصر" hint="سطر أو سطران يظهران تحت الاسم، قبل السعر.">
        <textarea value={form.shortDescription} onChange={(e) => form.setShortDescription(e.target.value)} rows={2} className={textareaCls} />
      </Field>

      <ListSection title="مميزات المنتج" hint="أيقونة وعنوان وشرح قصير لكل ميزة." addLabel="أضف ميزة" onAdd={features.add}>
        {features.rows.map((f, i) => (
          <div key={f.key} className="motion-enter p-2 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)] space-y-2">
            <div role="radiogroup" aria-label={`أيقونة الميزة ${i + 1}`} className="flex flex-wrap gap-1">
              {FEATURE_ICONS.map(({ id, icon: Icon, label }) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={f.icon === id}
                  title={label}
                  aria-label={label}
                  onClick={() => features.update(f.key, { icon: id })}
                  className={cn(
                    'motion-micro w-8 h-8 rounded-icon border flex items-center justify-center cursor-pointer',
                    f.icon === id
                      ? 'bg-[var(--c-brand)] text-[var(--c-on-brand)] border-transparent'
                      : 'bg-[var(--c-surface)] text-[var(--c-text-2)] border-[var(--c-line)] hover:bg-[var(--c-brand-soft)]',
                  )}
                >
                  <Icon className="w-4 h-4" />
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                value={f.title}
                onChange={(e) => features.update(f.key, { title: e.target.value })}
                placeholder="العنوان"
                aria-label={`عنوان الميزة ${i + 1}`}
                className={cn(smallInputCls, 'flex-1')}
              />
              <input
                value={f.text}
                onChange={(e) => features.update(f.key, { text: e.target.value })}
                placeholder="شرح قصير"
                aria-label={`شرح الميزة ${i + 1}`}
                className={cn(smallInputCls, 'flex-[2]')}
              />
              <RemoveRowButton label={`حذف الميزة ${i + 1}`} onClick={() => features.remove(f.key)} />
            </div>
          </div>
        ))}
      </ListSection>

      <ListSection title="لماذا تشتري هذا المنتج؟" hint="نقاط قصيرة تُقنع عميلك." addLabel="أضف سببًا" onAdd={reasons.add}>
        {reasons.rows.map((r, i) => (
          <div key={r.key} className="motion-enter flex gap-2">
            <input value={r.text} onChange={(e) => reasons.update(r.key, { text: e.target.value })} aria-label={`السبب ${i + 1}`} className={cn(smallInputCls, 'flex-1')} />
            <RemoveRowButton label={`حذف السبب ${i + 1}`} onClick={() => reasons.remove(r.key)} />
          </div>
        ))}
      </ListSection>

      <ListSection title="الأسئلة الشائعة" hint="السؤال وإجابته، وتظهر مغلقة ويفتح العميل ما يريده." addLabel="أضف سؤالًا" onAdd={faq.add}>
        {faq.rows.map((q, i) => (
          <div key={q.key} className="motion-enter p-2 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)] flex gap-2">
            <div className="flex-1 space-y-2">
              <input
                value={q.question}
                onChange={(e) => faq.update(q.key, { question: e.target.value })}
                placeholder="السؤال"
                aria-label={`السؤال ${i + 1}`}
                className={smallInputCls}
              />
              <textarea
                value={q.answer}
                onChange={(e) => faq.update(q.key, { answer: e.target.value })}
                placeholder="الإجابة"
                aria-label={`إجابة السؤال ${i + 1}`}
                rows={2}
                className={cn(textareaCls, 'text-xs')}
              />
            </div>
            <RemoveRowButton label={`حذف السؤال ${i + 1}`} onClick={() => faq.remove(q.key)} />
          </div>
        ))}
      </ListSection>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="سياسة الشحن لهذا المنتج" hint="إذا تركتها فارغة تظهر سياسة الشحن العامة لمتجرك.">
          <textarea value={form.shippingPolicy} onChange={(e) => form.setShippingPolicy(e.target.value)} rows={3} className={textareaCls} />
        </Field>
        <Field label="سياسة الاستبدال والاسترجاع" hint="إذا تركتها فارغة تظهر السياسة العامة لمتجرك.">
          <textarea value={form.returnPolicy} onChange={(e) => form.setReturnPolicy(e.target.value)} rows={3} className={textareaCls} />
        </Field>
      </div>
    </Card>
  );
}
