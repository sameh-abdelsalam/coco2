import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Award,
  Clock,
  ImagePlus,
  Leaf,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Truck,
  X,
  type LucideIcon,
} from 'lucide-react';
import { cn } from 'cn';
import { Switch } from '@/components/ui/switch';
import { generateProductCode, type Product, type ProductVariant } from '@/lib/products-data';
import { productsStore } from '@/lib/products-store';
import { ensureCategory, useCategories } from '@/lib/categories-store';

const CURRENCY = 'ج.م';
const MAX_IMAGE_MB = 8;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Icons a merchant can pick for a product feature. */
const FEATURE_ICONS: { id: string; icon: LucideIcon; label: string }[] = [
  { id: 'sparkles', icon: Sparkles, label: 'جودة' },
  { id: 'shield', icon: ShieldCheck, label: 'ضمان' },
  { id: 'truck', icon: Truck, label: 'شحن' },
  { id: 'leaf', icon: Leaf, label: 'طبيعي' },
  { id: 'award', icon: Award, label: 'تميّز' },
  { id: 'clock', icon: Clock, label: 'سرعة' },
  { id: 'star', icon: Star, label: 'تقييم' },
];

const inputCls =
  'motion-micro h-10 w-full px-3 rounded-control border border-[#C5CED9] bg-white text-sm text-[#17212F] placeholder:text-[#68778A] focus:outline-none focus:border-[#00A844] focus:ring-1 focus:ring-[#00A844]';
const textareaCls = cn(inputCls, 'h-auto py-2 resize-y leading-relaxed');
const smallInput = cn(inputCls, 'h-9 text-xs');
const addBtnCls =
  'motion-micro motion-press inline-flex items-center gap-1.5 px-3 py-2 rounded-control text-xs font-bold border border-dashed border-[#00A844] text-[#007E33] bg-[#E5F5EB]/50 hover:bg-[#E5F5EB] cursor-pointer';
const removeBtnCls =
  'motion-micro w-9 h-9 shrink-0 rounded-icon border border-rose-200 bg-white text-rose-600 flex items-center justify-center cursor-pointer hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed';

const digits = (v: string) => v.replace(/[^\d.]/g, '');
const intDigits = (v: string) => v.replace(/\D/g, '');
let nextKey = 1;
const key = () => nextKey++;

const Step: React.FC<{ n?: number; title: string; hint: string; children: React.ReactNode; aside?: React.ReactNode }> = ({ n, title, hint, children, aside }) => (
  <section className="motion-enter relative bg-white rounded-surface border border-[#C5CED9] shadow-xs p-4 sm:p-5 space-y-4">
    <header className="flex items-start justify-between gap-3">
      <div className="flex items-start gap-3">
        {n !== undefined && (
          <span className="w-8 h-8 shrink-0 rounded-icon bg-[#00A844] text-white text-sm font-bold flex items-center justify-center">{n}</span>
        )}
        <div>
          <h2 className="text-sm sm:text-base font-bold text-[#17212F]">{title}</h2>
          <p className="text-xs text-[#526174] mt-0.5">{hint}</p>
        </div>
      </div>
      {aside}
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

/** Number input with a unit shown inside it (ج.م, جرام, سم). */
const UnitInput: React.FC<{ value: string; onChange: (v: string) => void; unit: string; label: string; integer?: boolean; className?: string }> = ({
  value,
  onChange,
  unit,
  label,
  integer,
  className,
}) => (
  <div className={cn('relative', className)}>
    <input
      value={value}
      onChange={(e) => onChange(integer ? intDigits(e.target.value) : digits(e.target.value))}
      inputMode={integer ? 'numeric' : 'decimal'}
      placeholder="0"
      aria-label={label}
      className={cn(smallInput, 'pl-11')}
    />
    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] text-[#526174]">{unit}</span>
  </div>
);

/** Image slot: shows the picked image or a button to pick one. */
const ImagePicker: React.FC<{ src?: string; onPick: (url: string) => void; onClear: () => void; label: string; size?: string }> = ({
  src,
  onPick,
  onClear,
  label,
  size = 'w-12 h-12',
}) => {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className={cn('relative shrink-0', size)}>
      {src ? (
        <>
          <img src={src} alt={label} className="w-full h-full object-cover rounded-icon border border-[#C5CED9]" />
          <button
            type="button"
            onClick={onClear}
            aria-label={`إزالة ${label}`}
            className="absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full bg-white border border-[#C5CED9] text-rose-600 flex items-center justify-center cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => ref.current?.click()}
          aria-label={label}
          className="motion-micro w-full h-full rounded-icon border border-dashed border-[#AAB6C5] bg-white text-[#68778A] hover:bg-[#F1F4F7] flex items-center justify-center cursor-pointer"
        >
          <ImagePlus className="w-4 h-4" />
        </button>
      )}
      <input
        ref={ref}
        type="file"
        accept={IMAGE_TYPES.join(',')}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file && IMAGE_TYPES.includes(file.type) && file.size <= MAX_IMAGE_MB * 1024 * 1024) onPick(URL.createObjectURL(file));
        }}
      />
    </div>
  );
};

interface SubVariantDraft {
  key: number;
  name: string;
  sku: string;
  price: string;
  compareAt: string;
  cost: string;
  stock: string;
}
interface MainVariantDraft {
  key: number;
  name: string;
  sku: string;
  image?: string;
  subs: SubVariantDraft[];
}

const newSub = (): SubVariantDraft => ({ key: key(), name: '', sku: '', price: '', compareAt: '', cost: '', stock: '' });
const newMain = (): MainVariantDraft => ({ key: key(), name: '', sku: '', subs: [newSub()] });

/** Turns a saved product back into main variants with sub-variants for editing. */
const mainsFromProduct = (p: Product): MainVariantDraft[] => {
  const groups = new Map<string, MainVariantDraft>();
  p.variants.forEach((v) => {
    const [mainName, ...rest] = v.name.split(' / ');
    const subName = rest.join(' / ');
    const skuParts = v.sku.split('-');
    let main = groups.get(mainName);
    if (!main) {
      main = { key: key(), name: mainName, sku: skuParts.length > 1 ? skuParts.slice(0, -1).join('-') : '', image: v.image, subs: [] };
      groups.set(mainName, main);
    }
    main.subs.push({
      key: key(),
      name: subName,
      sku: v.sku,
      price: String(v.price),
      compareAt: v.compareAtPrice?.toString() ?? '',
      cost: v.costPrice?.toString() ?? '',
      stock: String(v.stock),
    });
  });
  return [...groups.values()];
};

/** A list of simple text rows (reasons, FAQ, features) with add and remove. */
function useRows<T extends { key: number }>(make: () => T, initial: T[] = []) {
  const [rows, setRows] = useState<T[]>(initial);
  return {
    rows,
    add: () => setRows((r) => [...r, make()]),
    remove: (k: number) => setRows((r) => r.filter((x) => x.key !== k)),
    update: (k: number, patch: Partial<T>) => setRows((r) => r.map((x) => (x.key === k ? { ...x, ...patch } : x))),
  };
}

/** Add a product, or edit one when `editId` is given. */
export const CreateProductPage: React.FC<{ editId?: string }> = ({ editId }) => {
  const navigate = useNavigate();
  const categories = useCategories();
  const existing = editId ? productsStore.get(editId) : undefined;
  const sp = existing?.storePage;
  const existingHasVariants = existing ? existing.hasVariants ?? existing.variants.length > 1 : false;
  const first = existing?.variants[0];

  // Step 1: details
  const [name, setName] = useState(existing?.name ?? '');
  const [code, setCode] = useState(() => existing?.code ?? generateProductCode());
  const [description, setDescription] = useState(existing?.description ?? '');

  // Step 2: images
  const [images, setImages] = useState<string[]>(existing?.images ?? (existing?.image ? [existing.image] : []));
  const [imageError, setImageError] = useState('');
  const imagesInput = useRef<HTMLInputElement>(null);

  // Step 3: variants or a single price
  const [hasVariants, setHasVariants] = useState(existingHasVariants);
  const [mains, setMains] = useState<MainVariantDraft[]>(() => (existing && existingHasVariants ? mainsFromProduct(existing) : [newMain()]));
  const [single, setSingle] = useState({
    price: !existingHasVariants && first ? String(first.price) : '',
    compareAt: !existingHasVariants ? first?.compareAtPrice?.toString() ?? '' : '',
    cost: !existingHasVariants ? first?.costPrice?.toString() ?? '' : '',
    stock: !existingHasVariants && first ? String(first.stock) : '',
  });

  // Store page (optional)
  const [subtitle, setSubtitle] = useState(sp?.subtitle ?? '');
  const [shortDescription, setShortDescription] = useState(sp?.shortDescription ?? '');
  const [keywords, setKeywords] = useState(sp?.keywords?.join('، ') ?? '');
  const features = useRows(
    () => ({ key: key(), icon: 'sparkles', title: '', text: '' }),
    (sp?.features ?? []).map((x) => ({ key: key(), ...x })),
  );
  const reasons = useRows(() => ({ key: key(), text: '' }), (sp?.reasons ?? []).map((text) => ({ key: key(), text })));
  const faq = useRows(() => ({ key: key(), question: '', answer: '' }), (sp?.faq ?? []).map((x) => ({ key: key(), ...x })));
  const [shippingPolicy, setShippingPolicy] = useState(sp?.shippingPolicy ?? '');
  const [returnPolicy, setReturnPolicy] = useState(sp?.returnPolicy ?? '');

  // Weight and size
  const dimStr = (n?: number) => (n === undefined ? '' : String(n));
  const [dims, setDims] = useState({
    weight: dimStr(existing?.shipping?.weight),
    length: dimStr(existing?.shipping?.length),
    width: dimStr(existing?.shipping?.width),
    height: dimStr(existing?.shipping?.height),
  });

  // Step 4: category
  const [category, setCategory] = useState(existing?.category ?? '');
  const [customCategory, setCustomCategory] = useState('');

  // Step 5: publishing
  const [published, setPublished] = useState(existing ? existing.status !== 'draft' : true);

  const [errors, setErrors] = useState<string[]>([]);

  // Free image previews when leaving the page.
  const imagesRef = useRef(images);
  imagesRef.current = images;
  useEffect(() => () => imagesRef.current.forEach((u) => u.startsWith('blob:') && URL.revokeObjectURL(u)), []);

  const addImages = (files: FileList | null) => {
    if (!files) return;
    const ok: string[] = [];
    let rejected = 0;
    Array.from(files).forEach((f) => {
      if (IMAGE_TYPES.includes(f.type) && f.size <= MAX_IMAGE_MB * 1024 * 1024) ok.push(URL.createObjectURL(f));
      else rejected++;
    });
    setImages((prev) => [...prev, ...ok]);
    setImageError(rejected ? `تم تجاهل ${rejected} ملف: الصيغة غير مدعومة أو الحجم أكبر من ${MAX_IMAGE_MB} ميجابايت.` : '');
  };

  const updateMain = (k: number, patch: Partial<MainVariantDraft>) => setMains((m) => m.map((x) => (x.key === k ? { ...x, ...patch } : x)));
  const updateSub = (mk: number, sk: number, patch: Partial<SubVariantDraft>) =>
    setMains((m) => m.map((x) => (x.key === mk ? { ...x, subs: x.subs.map((s) => (s.key === sk ? { ...s, ...patch } : s)) } : x)));

  const autoMainSku = (i: number) => `${code}-${i + 1}`;
  const autoSubSku = (main: MainVariantDraft, i: number, j: number) => `${main.sku.trim() || autoMainSku(i)}-${j + 1}`;
  const mainStock = (m: MainVariantDraft) => m.subs.reduce((s, x) => s + (Number(x.stock) || 0), 0);

  const finalCategory = customCategory.trim() || category;

  const validate = () => {
    const list: string[] = [];
    if (!name.trim()) list.push('اكتب اسم المنتج.');
    if (!code.trim()) list.push('اكتب كود المنتج أو ولّد كودًا جديدًا.');
    if (!finalCategory) list.push('اختر تصنيف المنتج أو اكتب تصنيفًا جديدًا.');
    if (hasVariants) {
      mains.forEach((m, i) => {
        if (!m.name.trim()) list.push(`اكتب اسم المتغير ${i + 1}.`);
        m.subs.forEach((s, j) => {
          const label = `المتغير الفرعي ${j + 1} في المتغير ${i + 1}`;
          if (!s.name.trim() && m.subs.length > 1) list.push(`اكتب اسم ${label}.`);
          if (!(Number(s.price) > 0)) list.push(`اكتب سعر بيع ${label}.`);
          if (s.stock === '') list.push(`اكتب مخزون ${label}.`);
        });
      });
      const skus = mains.flatMap((m, i) => m.subs.map((s, j) => s.sku.trim() || autoSubSku(m, i, j)));
      if (new Set(skus).size !== skus.length) list.push('أكواد المتغيرات (SKU) يجب ألا تتكرر.');
    } else {
      if (!(Number(single.price) > 0)) list.push('اكتب سعر بيع المنتج.');
      if (single.stock === '') list.push('اكتب مخزون المنتج.');
    }
    return list;
  };

  const handleSave = () => {
    const list = validate();
    setErrors(list);
    if (list.length) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const id = editId ?? `p_${Date.now()}`;
    const productCode = code.trim();
    const num = (v: string) => (v === '' ? undefined : Number(v));

    const variants: ProductVariant[] = hasVariants
      ? mains.flatMap((m, i) =>
          m.subs.map((s, j) => ({
            id: `${id}_v${i + 1}_${j + 1}`,
            name: s.name.trim() ? `${m.name.trim()} / ${s.name.trim()}` : m.name.trim(),
            sku: s.sku.trim() || autoSubSku(m, i, j),
            price: Number(s.price),
            compareAtPrice: num(s.compareAt),
            costPrice: num(s.cost),
            stock: Math.floor(Number(s.stock)),
            image: m.image,
          })),
        )
      : [
          {
            id: `${id}_v1`,
            name: 'أساسي',
            sku: productCode,
            price: Number(single.price),
            compareAtPrice: num(single.compareAt),
            costPrice: num(single.cost),
            stock: Math.floor(Number(single.stock)),
          },
        ];

    const product: Product = {
      id,
      name: name.trim(),
      code: productCode,
      category: finalCategory,
      description: description.trim() || undefined,
      images,
      image: images[0],
      hasVariants,
      variants,
      status: published ? 'published' : 'draft',
      storePage: {
        subtitle: subtitle.trim() || undefined,
        shortDescription: shortDescription.trim() || undefined,
        keywords: keywords.split(/[,،]/).map((k) => k.trim()).filter(Boolean),
        features: features.rows.filter((f) => f.title.trim()).map(({ icon, title, text }) => ({ icon, title: title.trim(), text: text.trim() })),
        reasons: reasons.rows.map((r) => r.text.trim()).filter(Boolean),
        faq: faq.rows.filter((q) => q.question.trim()).map(({ question, answer }) => ({ question: question.trim(), answer: answer.trim() })),
        shippingPolicy: shippingPolicy.trim() || undefined,
        returnPolicy: returnPolicy.trim() || undefined,
      },
      shipping: { weight: num(dims.weight), length: num(dims.length), width: num(dims.width), height: num(dims.height) },
    };
    ensureCategory(finalCategory);
    if (editId) productsStore.update(editId, product);
    else productsStore.add(product);
    navigate('/products');
  };

  const priceFields = (
    v: { price: string; compareAt: string; cost: string; stock: string },
    set: (patch: Partial<{ price: string; compareAt: string; cost: string; stock: string }>) => void,
    labelSuffix: string,
  ) => (
    <>
      <UnitInput value={v.price} onChange={(x) => set({ price: x })} unit={CURRENCY} label={`سعر البيع ${labelSuffix}`} />
      <UnitInput value={v.compareAt} onChange={(x) => set({ compareAt: x })} unit={CURRENCY} label={`السعر قبل الخصم ${labelSuffix}`} />
      <UnitInput value={v.cost} onChange={(x) => set({ cost: x })} unit={CURRENCY} label={`سعر الشراء ${labelSuffix}`} />
      <input
        value={v.stock}
        onChange={(e) => set({ stock: intDigits(e.target.value) })}
        inputMode="numeric"
        placeholder="0"
        aria-label={`المخزون ${labelSuffix}`}
        className={smallInput}
      />
    </>
  );

  if (editId && !existing) {
    return (
      <div className="bg-white rounded-surface border border-[#C5CED9] p-8 text-center space-y-3">
        <p className="text-sm font-bold text-[#17212F]">هذا المنتج غير موجود. ربما حُذف.</p>
        <button type="button" onClick={() => navigate('/products')} className="px-4 py-2 bg-[#00A844] text-white font-bold rounded-control text-xs cursor-pointer">
          العودة إلى المنتجات
        </button>
      </div>
    );
  }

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

      {/* Step 1: details */}
      <Step n={1} title="بيانات المنتج" hint="الاسم والكود والوصف.">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="اسم المنتج">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="قميص قطن أكسفورد" className={inputCls} />
          </Field>
          <Field label="كود المنتج (SKU)" hint="يُنشأ تلقائيًا، ويمكنك كتابة الكود الخاص بك بدلًا منه.">
            <div className="flex gap-2">
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                dir="ltr"
                className={cn(inputCls, 'text-right font-mono')}
              />
              <button
                type="button"
                onClick={() => setCode(generateProductCode())}
                className="motion-micro motion-press shrink-0 inline-flex items-center gap-1.5 px-3 rounded-control border border-[#C5CED9] bg-white text-xs font-bold text-[#17212F] hover:bg-[#F1F4F7] cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                كود جديد
              </button>
            </div>
          </Field>
        </div>
        <Field label="الوصف (اختياري)">
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className={textareaCls} />
        </Field>
      </Step>

      {/* Step 2: images */}
      <Step n={2} title="صور المنتج" hint={`صيغ JPG أو PNG أو WebP، بحد أقصى ${MAX_IMAGE_MB} ميجابايت للصورة. تُرفع الصور عند الحفظ.`}>
        <div className="flex flex-wrap gap-2">
          {images.map((src, i) => (
            <div key={src} className="relative w-24 h-24">
              <img src={src} alt={`صورة ${i + 1}`} className="w-full h-full object-cover rounded-container border border-[#C5CED9]" />
              {i === 0 ? (
                <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-badge bg-[#00A844] text-white text-[10px] font-bold">الرئيسية</span>
              ) : (
                <button
                  type="button"
                  onClick={() => setImages((prev) => [src, ...prev.filter((x) => x !== src)])}
                  className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-badge bg-white/90 text-[#17212F] text-[10px] font-bold border border-[#C5CED9] cursor-pointer"
                >
                  اجعلها الرئيسية
                </button>
              )}
              <button
                type="button"
                onClick={() => setImages((prev) => prev.filter((x) => x !== src))}
                aria-label={`حذف الصورة ${i + 1}`}
                className="absolute -top-1.5 -left-1.5 w-6 h-6 rounded-full bg-white border border-[#C5CED9] text-rose-600 flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => imagesInput.current?.click()}
            className="motion-micro w-24 h-24 rounded-container border border-dashed border-[#00A844] bg-[#E5F5EB]/40 hover:bg-[#E5F5EB] text-[#007E33] flex flex-col items-center justify-center gap-1 text-xs font-bold cursor-pointer"
          >
            <ImagePlus className="w-5 h-5" />
            أضف صورة
          </button>
          <input
            ref={imagesInput}
            type="file"
            multiple
            accept={IMAGE_TYPES.join(',')}
            className="hidden"
            onChange={(e) => {
              addImages(e.target.files);
              e.target.value = '';
            }}
          />
        </div>
        <p className="text-[11px] text-[#68778A]">الصورة الأولى هي التي تظهر في المتجر وفي قائمة المنتجات.</p>
        {imageError && <p className="text-xs text-rose-700">{imageError}</p>}
      </Step>

      {/* Step 3: variants */}
      <Step n={3} title="المتغيرات" hint="متغير رئيسي مثل اللون بصورته، وبداخله متغيرات فرعية مثل المقاسات بسعر بيعها ومخزونها. الأكواد تُنشأ تلقائيًا ويمكنك تغييرها.">
        <Switch
          checked={hasVariants}
          onChange={setHasVariants}
          label="هذا المنتج له متغيرات"
          description="مثل الألوان والمقاسات (أسود / L، أبيض / M)."
          className="p-3 rounded-container bg-[#F7F9FB] border border-[#E1E7EE]"
        />

        {!hasVariants ? (
          <div className="motion-enter space-y-1.5">
            <div className="hidden sm:grid grid-cols-4 gap-2 text-[11px] font-bold text-[#526174] px-1">
              <span>سعر البيع</span>
              <span>قبل الخصم (اختياري)</span>
              <span>سعر الشراء (اختياري)</span>
              <span>المخزون</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {priceFields(single, (p) => setSingle((s) => ({ ...s, ...p })), 'للمنتج')}
            </div>
          </div>
        ) : (
          <div className="motion-enter space-y-3">
            {mains.map((m, i) => (
              <div key={m.key} className="rounded-container border border-[#C5CED9] overflow-hidden">
                {/* Main variant */}
                <div className="flex flex-wrap items-end gap-2 p-3 bg-[#F1F4F7] border-b border-[#C5CED9]">
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] font-bold text-[#526174]">الصورة</span>
                    <ImagePicker src={m.image} onPick={(u) => updateMain(m.key, { image: u })} onClear={() => updateMain(m.key, { image: undefined })} label={`صورة المتغير ${i + 1}`} size="w-10 h-10" />
                  </div>
                  <Field label="المتغير" className="flex-1 min-w-[9rem]">
                    <input value={m.name} onChange={(e) => updateMain(m.key, { name: e.target.value })} placeholder="أسود" className={smallInput} />
                  </Field>
                  <Field label="الكود (SKU)" className="flex-1 min-w-[9rem]">
                    <input
                      value={m.sku}
                      onChange={(e) => updateMain(m.key, { sku: e.target.value.toUpperCase() })}
                      placeholder={autoMainSku(i)}
                      dir="ltr"
                      className={cn(smallInput, 'text-right font-mono')}
                    />
                  </Field>
                  <button
                    type="button"
                    onClick={() => setMains((prev) => prev.filter((x) => x.key !== m.key))}
                    disabled={mains.length === 1}
                    aria-label={`حذف المتغير ${i + 1}`}
                    className={removeBtnCls}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <p className="basis-full text-[11px] text-[#526174]">
                    سعر البيع والمخزون في المتغيرات الفرعية. إجمالي المخزون: <span className="font-bold text-[#17212F]">{mainStock(m)}</span>
                  </p>
                </div>

                {/* Sub-variants */}
                <div className="p-3 space-y-2">
                  <div className="hidden lg:grid grid-cols-[1.5fr_1.5fr_1fr_1fr_1fr_1fr_2.25rem] gap-2 text-[11px] font-bold text-[#526174] px-1">
                    <span>المتغير الفرعي</span>
                    <span>الكود (SKU)</span>
                    <span>سعر البيع</span>
                    <span>قبل الخصم (اختياري)</span>
                    <span>سعر الشراء (اختياري)</span>
                    <span>المخزون</span>
                    <span />
                  </div>
                  {m.subs.map((s, j) => (
                    <div key={s.key} className="motion-enter grid grid-cols-2 lg:grid-cols-[1.5fr_1.5fr_1fr_1fr_1fr_1fr_2.25rem] gap-2 items-center">
                      <input
                        value={s.name}
                        onChange={(e) => updateSub(m.key, s.key, { name: e.target.value })}
                        placeholder="L"
                        aria-label={`المتغير الفرعي ${j + 1}`}
                        className={smallInput}
                      />
                      <input
                        value={s.sku}
                        onChange={(e) => updateSub(m.key, s.key, { sku: e.target.value.toUpperCase() })}
                        placeholder={autoSubSku(m, i, j)}
                        dir="ltr"
                        aria-label={`كود المتغير الفرعي ${j + 1}`}
                        className={cn(smallInput, 'text-right font-mono')}
                      />
                      {priceFields(s, (p) => updateSub(m.key, s.key, p), `للمتغير الفرعي ${j + 1}`)}
                      <button
                        type="button"
                        onClick={() => updateMain(m.key, { subs: m.subs.filter((x) => x.key !== s.key) })}
                        disabled={m.subs.length === 1}
                        aria-label={`حذف المتغير الفرعي ${j + 1}`}
                        className={removeBtnCls}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  <button type="button" onClick={() => updateMain(m.key, { subs: [...m.subs, newSub()] })} className={addBtnCls}>
                    <Plus className="w-3.5 h-3.5" />
                    أضف متغيرًا فرعيًا تحت <span className="text-[#17212F] bg-white px-1.5 py-0.5 rounded-badge border border-[#C5CED9]">{m.name.trim() || `المتغير ${i + 1}`}</span>
                  </button>
                </div>
              </div>
            ))}
            <button type="button" onClick={() => setMains((prev) => [...prev, newMain()])} className={addBtnCls}>
              <Plus className="w-3.5 h-3.5" />
              أضف متغيرًا
            </button>
          </div>
        )}
      </Step>

      {/* Store product page (optional) */}
      <Step title="صفحة المنتج في المتجر" hint="اختياري. ما تكتبه هنا يظهر لعميلك تحت السعر، وما تتركه فارغًا لا يظهر.">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="سطر تحت الاسم">
            <input value={subtitle} onChange={(e) => setSubtitle(e.target.value)} className={inputCls} />
          </Field>
          <Field label="كلمات البحث" hint="افصل بينها بفاصلة. يجد العميل المنتج عندما يبحث بأي كلمة منها.">
            <input value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="قميص، قطن، رجالي" className={inputCls} />
          </Field>
        </div>
        <Field label="وصف مختصر" hint="سطر أو سطران يظهران تحت الاسم، قبل السعر.">
          <textarea value={shortDescription} onChange={(e) => setShortDescription(e.target.value)} rows={2} className={textareaCls} />
        </Field>

        {/* Features */}
        <div className="space-y-2">
          <div>
            <span className="block text-xs font-bold text-[#526174]">مميزات المنتج</span>
            <span className="block text-[11px] text-[#68778A]">أيقونة وعنوان وشرح قصير لكل ميزة.</span>
          </div>
          {features.rows.map((f, i) => (
            <div key={f.key} className="motion-enter p-2 rounded-container bg-[#F7F9FB] border border-[#E1E7EE] space-y-2">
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
                      f.icon === id ? 'bg-[#00A844] text-white border-transparent' : 'bg-white text-[#526174] border-[#C5CED9] hover:bg-[#F1F4F7]',
                    )}
                  >
                    <Icon className="w-4 h-4" />
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <input value={f.title} onChange={(e) => features.update(f.key, { title: e.target.value })} placeholder="العنوان" aria-label={`عنوان الميزة ${i + 1}`} className={cn(smallInput, 'flex-1')} />
                <input value={f.text} onChange={(e) => features.update(f.key, { text: e.target.value })} placeholder="شرح قصير" aria-label={`شرح الميزة ${i + 1}`} className={cn(smallInput, 'flex-[2]')} />
                <button type="button" onClick={() => features.remove(f.key)} aria-label={`حذف الميزة ${i + 1}`} className={removeBtnCls}>
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
          <button type="button" onClick={features.add} className={addBtnCls}>
            <Plus className="w-3.5 h-3.5" />
            أضف ميزة
          </button>
        </div>

        {/* Reasons */}
        <div className="space-y-2">
          <div>
            <span className="block text-xs font-bold text-[#526174]">لماذا تشتري هذا المنتج؟</span>
            <span className="block text-[11px] text-[#68778A]">نقاط قصيرة تُقنع عميلك.</span>
          </div>
          {reasons.rows.map((r, i) => (
            <div key={r.key} className="motion-enter flex gap-2">
              <input value={r.text} onChange={(e) => reasons.update(r.key, { text: e.target.value })} aria-label={`السبب ${i + 1}`} className={cn(smallInput, 'flex-1')} />
              <button type="button" onClick={() => reasons.remove(r.key)} aria-label={`حذف السبب ${i + 1}`} className={removeBtnCls}>
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          <button type="button" onClick={reasons.add} className={addBtnCls}>
            <Plus className="w-3.5 h-3.5" />
            أضف سببًا
          </button>
        </div>

        {/* FAQ */}
        <div className="space-y-2">
          <div>
            <span className="block text-xs font-bold text-[#526174]">الأسئلة الشائعة</span>
            <span className="block text-[11px] text-[#68778A]">السؤال وإجابته، وتظهر مغلقة ويفتح العميل ما يريده.</span>
          </div>
          {faq.rows.map((q, i) => (
            <div key={q.key} className="motion-enter p-2 rounded-container bg-[#F7F9FB] border border-[#E1E7EE] flex gap-2">
              <div className="flex-1 space-y-2">
                <input value={q.question} onChange={(e) => faq.update(q.key, { question: e.target.value })} placeholder="السؤال" aria-label={`السؤال ${i + 1}`} className={smallInput} />
                <textarea value={q.answer} onChange={(e) => faq.update(q.key, { answer: e.target.value })} placeholder="الإجابة" aria-label={`إجابة السؤال ${i + 1}`} rows={2} className={cn(textareaCls, 'text-xs')} />
              </div>
              <button type="button" onClick={() => faq.remove(q.key)} aria-label={`حذف السؤال ${i + 1}`} className={removeBtnCls}>
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          <button type="button" onClick={faq.add} className={addBtnCls}>
            <Plus className="w-3.5 h-3.5" />
            أضف سؤالًا
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="سياسة الشحن لهذا المنتج" hint="إذا تركتها فارغة تظهر سياسة الشحن العامة لمتجرك.">
            <textarea value={shippingPolicy} onChange={(e) => setShippingPolicy(e.target.value)} rows={3} className={textareaCls} />
          </Field>
          <Field label="سياسة الاستبدال والاسترجاع" hint="إذا تركتها فارغة تظهر السياسة العامة لمتجرك.">
            <textarea value={returnPolicy} onChange={(e) => setReturnPolicy(e.target.value)} rows={3} className={textareaCls} />
          </Field>
        </div>
      </Step>

      {/* Weight and size (optional) */}
      <Step title="الوزن والمقاسات" hint="اختياري. يساعد شركات الشحن على حساب التكلفة بدقة.">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Field label="الوزن">
            <UnitInput value={dims.weight} onChange={(v) => setDims((d) => ({ ...d, weight: v }))} unit="جرام" label="الوزن" integer />
          </Field>
          <Field label="الطول">
            <UnitInput value={dims.length} onChange={(v) => setDims((d) => ({ ...d, length: v }))} unit="سم" label="الطول" />
          </Field>
          <Field label="العرض">
            <UnitInput value={dims.width} onChange={(v) => setDims((d) => ({ ...d, width: v }))} unit="سم" label="العرض" />
          </Field>
          <Field label="الارتفاع">
            <UnitInput value={dims.height} onChange={(v) => setDims((d) => ({ ...d, height: v }))} unit="سم" label="الارتفاع" />
          </Field>
        </div>
      </Step>

      {/* Step 4: category */}
      <Step n={4} title="التصنيف" hint="يساعد عملاءك على إيجاد المنتج في متجرك.">
        <div role="radiogroup" aria-label="التصنيف" className="flex flex-wrap gap-1.5">
          {categories.map(({ id, name: c }) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={!customCategory.trim() && category === c}
              onClick={() => {
                setCategory(c);
                setCustomCategory('');
              }}
              className={cn(
                'motion-micro motion-press px-3 py-2 rounded-control text-xs font-bold border cursor-pointer',
                !customCategory.trim() && category === c ? 'bg-[#00A844] text-white border-transparent' : 'bg-white text-[#17212F] border-[#C5CED9] hover:bg-[#F1F4F7]',
              )}
            >
              {c}
            </button>
          ))}
        </div>
        <Field label="أو اكتب تصنيفًا جديدًا" className="max-w-sm">
          <input value={customCategory} onChange={(e) => setCustomCategory(e.target.value)} placeholder="مثل: ملابس رياضية" className={inputCls} />
        </Field>
      </Step>

      {/* Step 5: publishing */}
      <Step n={5} title="حالة النشر" hint="المسودة لا تظهر في متجرك حتى تنشرها.">
        <Switch
          checked={published}
          onChange={setPublished}
          label={published ? 'منشور' : 'مسودة'}
          description={published ? 'سيظهر المنتج في متجرك بعد الحفظ مباشرة.' : 'سيُحفظ المنتج ولن يظهر في متجرك حتى تنشره.'}
          className="p-3 rounded-container bg-[#F7F9FB] border border-[#E1E7EE]"
        />
      </Step>

      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={() => navigate('/products')}
          className="motion-micro motion-press px-5 py-2.5 bg-white text-[#17212F] hover:bg-[#F1F4F7] border border-[#C5CED9] text-sm font-bold rounded-control cursor-pointer"
        >
          إلغاء
        </button>
        <button
          type="button"
          onClick={handleSave}
          className="motion-micro motion-press px-6 py-2.5 bg-[#00A844] text-white hover:bg-[#008F3A] text-sm font-bold rounded-control cursor-pointer"
        >
          {editId ? 'حفظ التعديلات' : published ? 'حفظ ونشر المنتج' : 'حفظ كمسودة'}
        </button>
      </div>
    </div>
  );
};
