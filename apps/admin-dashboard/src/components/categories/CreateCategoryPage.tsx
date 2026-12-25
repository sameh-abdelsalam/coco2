import React, { useState } from 'react';
import { Card } from '@/components/ui/card';
import { useNavigate } from 'react-router-dom';
import { Eye, Image, ImagePlus, Tag, X } from 'lucide-react';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { addCategory, categoriesStore, renameCategory, slugify } from '@/lib/categories-store';
import { Field, FormActions, scrollToFirstError, type FieldErrors, RecordNotFound, inputCls } from '@/components/common/form';
import { IMAGE_ACCEPT, MAX_IMAGE_MB } from '@/lib/images';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { useImageUpload } from '@/hooks/use-image-upload';
import { notify } from '@/lib/notify';

/** Create a category, or edit one when `editId` is given. */
export const CreateCategoryPage: React.FC<{ editId?: string }> = ({ editId }) => {
  const navigate = useNavigate();
  const existing = editId ? categoriesStore.get(editId) : undefined;

  const [name, setName] = useState(existing?.name ?? '');
  const [slug, setSlug] = useState(existing?.slug ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [image, setImage] = useState<string | undefined>(existing?.image);
  const [published, setPublished] = useState(existing ? existing.status === 'published' : true);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const { upload, uploading } = useImageUpload();

  if (editId && !existing) {
    return <RecordNotFound message="هذه الفئة غير موجودة. ربما حُذفت." backLabel="العودة إلى الفئات" onBack={() => navigate('/categories')} />;
  }

  const handleSave = async () => {
    if (saving) return;
    const list: FieldErrors = {};
    const trimmed = name.trim();
    if (!trimmed) list.name ??= 'اكتب اسم الفئة.';
    if (categoriesStore.getAll().some((c) => c.name === trimmed && c.id !== editId)) list.name ??= 'توجد فئة بهذا الاسم بالفعل.';
    const cleanSlug = slug.trim();
    if (cleanSlug && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(cleanSlug)) list.slug ??= 'الرابط أحرف إنجليزية صغيرة وأرقام وشرطات بينها، ولا يبدأ ولا ينتهي بشرطة.';
    if (cleanSlug && categoriesStore.getAll().some((c) => c.slug === cleanSlug && c.id !== editId)) list.slug ??= 'توجد فئة بهذا الرابط بالفعل.';
    setErrors(list);
    if (Object.keys(list).length) {
      scrollToFirstError();
      return;
    }
    const data = {
      name: trimmed,
      slug: slug.trim() || slugify(trimmed),
      description: description.trim() || undefined,
      image,
      status: published ? ('published' as const) : ('hidden' as const),
    };
    setSaving(true);
    const error = editId ? await renameCategory(editId, data) : await addCategory(data);
    setSaving(false);
    if (error) return void notify.error('تعذّر حفظ الفئة', { description: error });
    notify.success(editId ? 'تم حفظ تعديلات الفئة' : 'تمت إضافة الفئة', { description: trimmed });
    navigate('/categories');
  };

  return (
    <div className="space-y-3 pb-8">
      <Card icon={Tag} title="بيانات الفئة" description="الاسم الذي يراه عملاؤك، والرابط في المتجر، ووصف اختياري.">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field error={errors.name} label="اسم الفئة">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: ملابس رياضية" className={inputCls} />
          </Field>
          <Field label="الرابط في المتجر" error={errors.slug} hint="حروف إنجليزية وأرقام فقط. إذا تركته فارغًا يُنشأ تلقائيًا.">
            <input
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}
              dir="ltr"
              placeholder="sports-wear"
              className={cn(inputCls, 'text-right font-mono')}
            />
          </Field>
        </div>
        <Field label="الوصف (اختياري)">
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className={cn(inputCls, 'h-auto py-2 resize-y leading-relaxed')} />
        </Field>
      </Card>

      <Card icon={Image} title="صورة الفئة" description={`صيغة JPG أو PNG أو WebP، بحد أقصى ${MAX_IMAGE_MB} ميجابايت. تظهر في المتجر بجانب اسم الفئة.`}>
        <div className="flex items-center gap-3">
          {uploading > 0 ? (
            <div className="w-24 h-24 rounded-container border border-[var(--c-line)] bg-[var(--c-surface)] flex items-center justify-center" aria-label="جارٍ رفع الصورة">
              <DotsSpinner />
            </div>
          ) : image ? (
            <div className="relative w-24 h-24">
              <img src={image} alt="صورة الفئة" className="w-full h-full object-cover rounded-container border border-[var(--c-line)]" />
              <button
                type="button"
                onClick={() => setImage(undefined)}
                aria-label="حذف الصورة"
                className="absolute -top-1.5 -left-1.5 w-6 h-6 rounded-icon bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-rose-600 flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="motion-micro w-24 h-24 rounded-container border border-dashed border-[var(--c-brand)] bg-[var(--c-brand-soft)]/40 hover:bg-[var(--c-brand-soft)] text-[var(--c-brand)] flex flex-col items-center justify-center gap-1 text-xs font-bold cursor-pointer"
            >
              <ImagePlus className="w-5 h-5" />
              أضف صورة
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept={IMAGE_ACCEPT}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void upload([file]).then(([url]) => url && setImage(url));
            }}
          />
        </div>
      </Card>

      <Card icon={Eye} title="حالة الظهور" description="الفئة المخفية لا تظهر في متجرك هي ومنتجاتها، وتبقى كلها في لوحتك كما هي.">
        <Switch
          checked={published}
          onChange={setPublished}
          label={published ? 'ظاهرة في المتجر' : 'مخفية'}
          description={published ? 'سيرى عملاؤك هذه الفئة في متجرك.' : 'لن تظهر هذه الفئة ومنتجاتها لعملائك حتى تجعلها ظاهرة.'}
          className="p-3 rounded-container bg-[var(--c-surface-2)] border border-[var(--c-line)]"
        />
      </Card>

      <FormActions
        saveLabel={editId ? 'حفظ التعديلات' : 'حفظ الفئة'}
        saving={saving}
        disabled={uploading > 0}
        onSave={() => void handleSave()}
        onCancel={() => navigate('/categories')}
      />
    </div>
  );
};
