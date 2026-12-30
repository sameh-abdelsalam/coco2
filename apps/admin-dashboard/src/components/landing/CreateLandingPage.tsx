import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Code2, FileText } from 'lucide-react';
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
  <img src="{{ product.image }}" alt="{{ product.name }}" style="width: 100%; border-radius: 7px" />
  <p>{{ product.description }}</p>
  <p><strong>{{ product.sale_price | money }}</strong></p>
  <div data-coco-order-form="{{ product.id }}"></div>
</section>`;

const codeCls = cn(inputCls, 'h-64 py-2 font-mono text-xs leading-relaxed');

/** Create a landing page, or edit one when `editId` is given: preview it as customers would see it, publish it, or leave. */
export function CreateLandingPage({ editId }: { editId?: string }) {
  const navigate = useNavigate();
  const [products] = useCollection(productsStore);
  const [page, setPage] = useState<LandingPage | null | 'missing' | 'failed'>(null);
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
        const details = p.draftDetails ?? p;
        setTitle(details.title);
        setSlug(details.slug);
        setDescription(details.description);
        setProductId(details.productId);
        setBody(p.hasDraft ? (p.draftBody ?? '') : p.body);
        setStyle(p.hasDraft ? (p.draftStyle ?? '') : p.style);
      },
      (e) => setPage(e instanceof ApiError && e.status === 404 ? 'missing' : 'failed'),
    );
  }, [editId]);

  if (editId && page === 'failed')
    return <RecordNotFound message="تعذّر تحميل صفحة الهبوط. أعد فتح الصفحة للمحاولة مرة أخرى." backLabel="العودة إلى صفحات الهبوط" onBack={() => navigate('/design/ai')} />;
  if (editId && page === 'missing') return <RecordNotFound message="هذه الصفحة غير موجودة. ربما حُذفت." backLabel="العودة إلى صفحات الهبوط" onBack={() => navigate('/design/ai')} />;
  if (editId && page === null)
    return (
      <div className="flex justify-center py-10">
        <DotsSpinner />
      </div>
    );
  const saved = page && page !== 'missing' && page !== 'failed' ? page : null;

  /** publish: the page goes live. preview: kept unpublished and opened as customers would see it. */
  const save = async (mode: 'publish' | 'preview') => {
    const list: FieldErrors = {};
    if (!title.trim()) list.title = 'اكتب عنوان الصفحة.';
    if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(slug)) list.slug = 'الرابط حروف إنجليزية صغيرة وأرقام وشرطات بينها، ولا يبدأ ولا ينتهي بشرطة.';
    if (body.includes('product.') && !productId) list.productId = 'اختر منتج الصفحة، فالقالب يعرض بيانات منتج.';
    if (!body.trim()) list.body = 'قالب الصفحة مطلوب.';
    setErrors(list);
    if (Object.keys(list).length) return scrollToFirstError();
    // Opened now, inside the click, so the browser does not block it; the address comes after the save.
    const tab = mode === 'preview' ? window.open('', '_blank') : null;
    if (tab) tab.opener = null;
    setSaving(true);
    try {
      const p = await saveLandingPage(saved?.id, { title: title.trim(), slug, description, productId, body, style });
      setPage(p); // saved: if the next step fails, trying again updates this page and never adds a second
      if (mode === 'preview') {
        const url = await renewPagePreview(p.id);
        if (tab) tab.location.href = url;
        else window.open(url, '_blank', 'noopener');
        if (!saved) navigate(`/landing/${p.id}/edit`, { replace: true });
        return;
      }
      await pageAction(p.id, 'publish');
      notify.success('نُشرت الصفحة', { description: p.url.slice(0, -p.slug.length) + slug }); // p.url is still the address before publishing
      navigate('/design/ai');
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fields).length) {
        setErrors(e.fields);
        scrollToFirstError();
      } else notify.error('تعذّر حفظ الصفحة', { description: errorMessage(e) });
      tab?.close();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3 pb-8">
      <Card icon={FileText} title="بيانات الصفحة" description="العنوان يظهر في تبويب المتصفح، والرابط هو عنوان الصفحة على متجرك.">
        <Field label="عنوان الصفحة" error={errors.title}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className={cn(inputCls, 'max-w-sm')} />
        </Field>
        <Field label="رابط الصفحة" hint={`تفتح على متجرك في /${slug}`} error={errors.slug}>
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

      <Card icon={Code2} title="تصميم الصفحة" description="تكتبه أداة الذكاء الاصطناعي عادة. يمكن تعديله هنا، وفورم الطلب يضعه السطر data-coco-order-form.">
        <Field label="قالب الصفحة (Liquid)" error={errors.body}>
          <textarea value={body} onChange={(e) => setBody(e.target.value)} dir="ltr" spellCheck={false} className={codeCls} />
        </Field>
        <Field label="التنسيق (CSS، اختياري)" error={errors.style}>
          <textarea value={style} onChange={(e) => setStyle(e.target.value)} dir="ltr" spellCheck={false} className={cn(codeCls, 'h-40')} />
        </Field>
        {saved?.hasDraft && saved.published && <StatusNote tone="waiting" text="فيها تعديل لم يُنشر بعد. العملاء يرون النسخة المنشورة حتى تضغط «نشر الصفحة»." />}
        {saved && !saved.hasDraft && saved.published && <StatusNote tone="success" text={`الصفحة منشورة على ${saved.url}`} />}
      </Card>

      <FormActions
        saveLabel="نشر الصفحة"
        saving={saving}
        onSave={() => void save('publish')}
        secondary={{ label: 'معاينة', onClick: () => void save('preview') }}
        onCancel={() => navigate('/design/ai')}
      />
    </div>
  );
}
