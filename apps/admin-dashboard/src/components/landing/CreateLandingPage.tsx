import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Code2, Eye, FileText, Send } from 'lucide-react';
import { cn } from 'cn';
import { Card } from '@/components/ui/card';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { StatusNote } from '@/components/data-table';
import { SearchSelect } from '@/components/common/SearchSelect';
import { Field, FormActions, RecordNotFound, scrollToFirstError, inputCls, type FieldErrors } from '@/components/common/form';
import { useCollection } from '@/lib/collection';
import { productsStore } from '@/lib/products-store';
import { ApiError, errorMessage } from '@/lib/api/client';
import { fetchLandingPage, pageAction, renewPagePreview, saveLandingPage, type LandingPage } from '@/lib/api/pages-api';
import { notify } from '@/lib/notify';

/** A working start for a page written without an AI tool: the product, its gallery and the order form. */
const STARTER = `<section style="max-width: 720px; margin: 0 auto; padding: 24px 16px; text-align: center">
  <h1>{{ product.name }}</h1>
  <img src="{{ product.image }}" alt="{{ product.name }}" style="width: 100%; border-radius: 12px" />
  <p>{{ product.description }}</p>
  <p><strong>{{ product.price | money }}</strong></p>
  <div data-koko-order-form="{{ product.id }}"></div>
</section>`;

const codeCls = cn(inputCls, 'h-64 py-2 font-mono text-xs leading-relaxed');

/** Create a landing page, or edit one when `editId` is given. Every save is a draft with a preview link. */
export function CreateLandingPage({ editId }: { editId?: string }) {
  const navigate = useNavigate();
  const [products] = useCollection(productsStore);
  const [page, setPage] = useState<LandingPage | null | 'missing'>(null);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState(() => `page-${Math.random().toString(36).slice(2, 7)}`);
  const [description, setDescription] = useState('');
  const [productId, setProductId] = useState('');
  const [body, setBody] = useState(STARTER);
  const [style, setStyle] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editId) return;
    fetchLandingPage(editId).then(
      (p) => {
        setPage(p);
        setTitle(p.title);
        setSlug(p.slug);
        setDescription(p.description);
        setProductId(p.productId);
        setBody(p.hasDraft ? (p.draftBody ?? '') : p.body);
        setStyle(p.hasDraft ? (p.draftStyle ?? '') : p.style);
      },
      () => setPage('missing'),
    );
  }, [editId]);

  if (editId && page === 'missing') return <RecordNotFound message="هذه الصفحة غير موجودة. ربما حُذفت." backLabel="العودة إلى صفحات الهبوط" onBack={() => navigate('/landing')} />;
  if (editId && page === null)
    return (
      <div className="flex justify-center py-10">
        <DotsSpinner />
      </div>
    );
  const saved = page && page !== 'missing' ? page : null;

  const save = async () => {
    const list: FieldErrors = {};
    if (!title.trim()) list.title = 'اكتب عنوان الصفحة.';
    if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(slug)) list.slug = 'الرابط حروف إنجليزية صغيرة وأرقام وشرطات فقط.';
    if (body.includes('product.') && !productId) list.productId = 'اختر منتج الصفحة، فالقالب يعرض بيانات منتج.';
    if (!body.trim()) list.body = 'قالب الصفحة مطلوب.';
    setErrors(list);
    if (Object.keys(list).length) return scrollToFirstError();
    setSaving(true);
    try {
      const p = await saveLandingPage(saved?.id, { title: title.trim(), slug, description, productId, body, style });
      setPage(p);
      notify.success('حُفظت المسودة', { description: 'عاينها، ثم انشرها ليراها العملاء.' });
      if (!saved) navigate(`/landing/${p.id}/edit`, { replace: true });
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fields).length) {
        setErrors(e.fields);
        scrollToFirstError();
      } else notify.error('تعذّر حفظ الصفحة', { description: errorMessage(e) });
    } finally {
      setSaving(false);
    }
  };

  const preview = async () => {
    if (!saved) return;
    try {
      window.open(await renewPagePreview(saved.id), '_blank', 'noopener');
    } catch (e) {
      notify.error('تعذّر تجهيز رابط المعاينة', { description: errorMessage(e) });
    }
  };

  const publish = async () => {
    if (!saved) return;
    try {
      await pageAction(saved.id, 'publish');
      notify.success('نُشرت الصفحة', { description: saved.url });
      setPage(await fetchLandingPage(saved.id));
    } catch (e) {
      notify.error('تعذّر نشر الصفحة', { description: errorMessage(e) });
    }
  };

  return (
    <div className="space-y-3 pb-8">
      <Card icon={FileText} title="بيانات الصفحة" description="العنوان يظهر في تبويب المتصفح، والرابط هو عنوان الصفحة على متجرك.">
        <Field label="عنوان الصفحة" error={errors.title}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className={cn(inputCls, 'max-w-sm')} />
        </Field>
        <Field label="رابط الصفحة" hint={`تفتح على متجرك في /p/${slug}`} error={errors.slug}>
          <input
            value={slug}
            onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
            maxLength={63}
            dir="ltr"
            className={cn(inputCls, 'max-w-sm font-mono')}
          />
        </Field>
        <Field label="منتج الصفحة" hint="بياناته وفورم طلبه في الصفحة: الاسم والصور والسعر والاختيارات." error={errors.productId}>
          <SearchSelect
            value={productId}
            onChange={setProductId}
            label="منتج الصفحة"
            placeholder="ابحث باسم المنتج"
            options={products.filter((p) => p.status !== 'draft').map((p) => ({ value: p.id, label: p.name }))}
            invalid={!!errors.productId}
            className="max-w-sm"
          />
        </Field>
        <Field label="وصف قصير (اختياري)" hint="يظهر في نتائج البحث وعند مشاركة الرابط." error={errors.description}>
          <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} className={cn(inputCls, 'max-w-sm')} />
        </Field>
      </Card>

      <Card icon={Code2} title="تصميم الصفحة" description="تكتبه أداة الذكاء الاصطناعي عادة. يمكن تعديله هنا، وفورم الطلب يضعه السطر data-koko-order-form.">
        <Field label="قالب الصفحة (Liquid)" error={errors.body}>
          <textarea value={body} onChange={(e) => setBody(e.target.value)} dir="ltr" spellCheck={false} className={codeCls} />
        </Field>
        <Field label="التنسيق (CSS، اختياري)" error={errors.style}>
          <textarea value={style} onChange={(e) => setStyle(e.target.value)} dir="ltr" spellCheck={false} className={cn(codeCls, 'h-40')} />
        </Field>
        {saved?.hasDraft && (
          <div className="space-y-2">
            <StatusNote tone="waiting" text="مسودة محفوظة لا يراها العملاء حتى تنشرها." />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void preview()}
                className="motion-micro motion-press inline-flex items-center gap-1.5 h-10 px-3 rounded-control text-xs border border-[#C8C8C8] bg-white text-[#333333] cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                معاينة
              </button>
              <button
                type="button"
                onClick={() => void publish()}
                className="motion-micro motion-press inline-flex items-center gap-1.5 h-10 px-3 rounded-control text-xs bg-[#0F9D58] text-white hover:bg-[#0B5E3B] cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                نشر الصفحة
              </button>
            </div>
          </div>
        )}
        {saved && !saved.hasDraft && saved.published && <StatusNote tone="success" text={`الصفحة منشورة على ${saved.url}`} />}
      </Card>

      <FormActions saveLabel="حفظ مسودة" saving={saving} onSave={() => void save()} onCancel={() => navigate('/landing')} cancelLabel="رجوع" />
    </div>
  );
}
