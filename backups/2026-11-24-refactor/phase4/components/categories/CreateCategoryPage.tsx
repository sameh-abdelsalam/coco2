import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ImagePlus, X } from 'lucide-react';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { categoriesStore, renameCategory, slugify } from '@/lib/categories-store';

const MAX_IMAGE_MB = 8;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const inputCls =
  'motion-micro h-10 w-full px-3 rounded-control border border-[#C5CED9] bg-white text-sm text-[#17212F] placeholder:text-[#68778A] focus:outline-none focus:border-[#00A844] focus:ring-1 focus:ring-[#00A844]';

const Step: React.FC<{ n: number; title: string; hint: string; children: React.ReactNode }> = ({ n, title, hint, children }) => (
  <section className="motion-enter relative bg-white rounded-surface border border-[#C5CED9] shadow-xs p-4 sm:p-5 space-y-4">
    <header className="flex items-start gap-3">
      <span className="w-8 h-8 shrink-0 rounded-icon bg-[#00A844] text-white text-sm font-bold flex items-center justify-center">{n}</span>
      <div>
        <h2 className="text-sm sm:text-base font-bold text-[#17212F]">{title}</h2>
        <p className="text-xs text-[#526174] mt-0.5">{hint}</p>
      </div>
    </header>
    {children}
  </section>
);

const Field: React.FC<{ label: string; hint?: string; children: React.ReactNode; className?: string }> = ({ label, hint, children, className }) => (
  <label className={cn('flex flex-col gap-1.5', className)}>
    <span className="text-xs font-bold text-[#526174]">{label}</span>
    {children}
    {hint && <span className="text-[11px] text-[#68778A]">{hint}</span>}
  </label>
);

/** Create a category, or edit one when `editId` is given. */
export const CreateCategoryPage: React.FC<{ editId?: string }> = ({ editId }) => {
  const navigate = useNavigate();
  const existing = editId ? categoriesStore.get(editId) : undefined;

  const [name, setName] = useState(existing?.name ?? '');
  const [slug, setSlug] = useState(existing?.slug ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [image, setImage] = useState<string | undefined>(existing?.image);
  const [published, setPublished] = useState(existing ? existing.status === 'published' : true);
  const [errors, setErrors] = useState<string[]>([]);
  const fileRef = React.useRef<HTMLInputElement>(null);

  if (editId && !existing) {
    return (
      <div className="bg-white rounded-surface border border-[#C5CED9] p-8 text-center space-y-3">
        <p className="text-sm font-bold text-[#17212F]">هذه الفئة غير موجودة. ربما حُذفت.</p>
        <button
          type="button"
          onClick={() => navigate('/categories')}
          className="px-4 py-2 bg-[#00A844] text-white font-bold rounded-control text-xs cursor-pointer"
        >
          العودة إلى الفئات
        </button>
      </div>
    );
  }

  const handleSave = () => {
    const list: string[] = [];
    const trimmed = name.trim();
    if (!trimmed) list.push('اكتب اسم الفئة.');
    if (categoriesStore.getAll().some((c) => c.name === trimmed && c.id !== editId)) list.push('توجد فئة بهذا الاسم بالفعل.');
    setErrors(list);
    if (list.length) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const data = {
      name: trimmed,
      slug: slug.trim() || slugify(trimmed),
      description: description.trim() || undefined,
      image,
      status: published ? ('published' as const) : ('hidden' as const),
    };
    if (editId) renameCategory(editId, data);
    else categoriesStore.add({ id: `c_${Date.now()}`, ...data });
    navigate('/categories');
  };

  return (
    <div className="space-y-3 pb-8">
      {errors.length > 0 && (
        <div role="alert" className="motion-enter rounded-container border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800 space-y-1">
          <p className="font-bold">أكمل البيانات التالية قبل الحفظ:</p>
          <ul className="list-disc pr-5 space-y-0.5">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}

      <Step n={1} title="بيانات الفئة" hint="الاسم الذي يراه عملاؤك، والرابط في المتجر، ووصف اختياري.">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="اسم الفئة">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="ملابس رياضية" className={inputCls} />
          </Field>
          <Field label="الرابط في المتجر" hint="حروف إنجليزية وأرقام فقط. إذا تركته فارغًا يُنشأ تلقائيًا.">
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
      </Step>

      <Step n={2} title="صورة الفئة" hint={`صيغة JPG أو PNG أو WebP، بحد أقصى ${MAX_IMAGE_MB} ميجابايت. تظهر في المتجر بجانب اسم الفئة.`}>
        <div className="flex items-center gap-3">
          {image ? (
            <div className="relative w-24 h-24">
              <img src={image} alt="صورة الفئة" className="w-full h-full object-cover rounded-container border border-[#C5CED9]" />
              <button
                type="button"
                onClick={() => setImage(undefined)}
                aria-label="حذف الصورة"
                className="absolute -top-1.5 -left-1.5 w-6 h-6 rounded-full bg-white border border-[#C5CED9] text-rose-600 flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="motion-micro w-24 h-24 rounded-container border border-dashed border-[#00A844] bg-[#E5F5EB]/40 hover:bg-[#E5F5EB] text-[#007E33] flex flex-col items-center justify-center gap-1 text-xs font-bold cursor-pointer"
            >
              <ImagePlus className="w-5 h-5" />
              أضف صورة
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept={IMAGE_TYPES.join(',')}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file && IMAGE_TYPES.includes(file.type) && file.size <= MAX_IMAGE_MB * 1024 * 1024) setImage(URL.createObjectURL(file));
            }}
          />
        </div>
      </Step>

      <Step n={3} title="حالة الظهور" hint="الفئة المخفية لا تظهر في متجرك، وتبقى منتجاتها كما هي.">
        <Switch
          checked={published}
          onChange={setPublished}
          label={published ? 'ظاهرة في المتجر' : 'مخفية'}
          description={published ? 'سيرى عملاؤك هذه الفئة في متجرك.' : 'لن تظهر هذه الفئة لعملائك حتى تجعلها ظاهرة.'}
          className="p-3 rounded-container bg-[#F7F9FB] border border-[#E1E7EE]"
        />
      </Step>

      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={() => navigate('/categories')}
          className="motion-micro motion-press px-5 py-2.5 bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9] text-sm font-bold rounded-control cursor-pointer"
        >
          إلغاء
        </button>
        <button
          type="button"
          onClick={handleSave}
          className="motion-micro motion-press px-6 py-2.5 bg-[#00A844] text-white hover:bg-[#008F3A] text-sm font-bold rounded-control cursor-pointer"
        >
          {editId ? 'حفظ التعديلات' : 'حفظ الفئة'}
        </button>
      </div>
    </div>
  );
};
