import type { FieldErrors } from '@/components/common/form';
import { useEffect, useRef, useState } from 'react';
import { generateProductCode } from '@/lib/products-data';
import { productsStore, saveProduct } from '@/lib/products-store';
import { ensureCategory } from '@/lib/categories-store';
import { useRows } from '@/hooks/use-rows';
import {
  buildProduct,
  mainsFromProduct,
  newMain,
  rowKey,
  validateProduct,
  type FaqDraft,
  type FeatureDraft,
  type MainVariantDraft,
  type PriceDraft,
  type ProductFormValues,
  type ReasonDraft,
  type SubVariantDraft,
} from './product-draft';

const dimStr = (n?: number) => (n === undefined ? '' : String(n));

/**
 * State of the create/edit product form, filled from the saved product in edit mode.
 * `save` validates, writes to the products store (adding a new category if typed) and
 * returns the error list; an empty list means it was saved.
 */
export function useProductForm(editId?: string) {
  const existing = editId ? productsStore.get(editId) : undefined;
  const sp = existing?.storePage;
  const existingHasVariants = existing ? (existing.hasVariants ?? existing.variants.length > 1) : false;
  const first = existing?.variants[0];

  const [name, setName] = useState(existing?.name ?? '');
  const [code, setCode] = useState(() => existing?.code ?? generateProductCode());
  const [description, setDescription] = useState(existing?.description ?? '');

  const [images, setImages] = useState<string[]>(existing?.images ?? (existing?.image ? [existing.image] : []));

  const [hasVariants, setHasVariants] = useState(existingHasVariants);
  const [mains, setMains] = useState<MainVariantDraft[]>(() => (existing && existingHasVariants ? mainsFromProduct(existing) : [newMain()]));
  const [single, setSingle] = useState<PriceDraft>({
    price: !existingHasVariants && first ? String(first.price) : '',
    compareAt: !existingHasVariants ? (first?.compareAtPrice?.toString() ?? '') : '',
    cost: !existingHasVariants ? (first?.costPrice?.toString() ?? '') : '',
    stock: !existingHasVariants && first ? String(first.stock) : '',
    saved: !existingHasVariants && first ? { id: first.id, stock: String(first.stock) } : undefined,
  });

  const [subtitle, setSubtitle] = useState(sp?.subtitle ?? '');
  const [shortDescription, setShortDescription] = useState(sp?.shortDescription ?? '');
  const [seoTitle, setSeoTitle] = useState(sp?.seoTitle ?? '');
  const [seoDescription, setSeoDescription] = useState(sp?.seoDescription ?? '');
  const [keywords, setKeywords] = useState(sp?.keywords?.join('، ') ?? '');
  const features = useRows<FeatureDraft>(
    () => ({ key: rowKey(), icon: 'sparkles', title: '', text: '' }),
    (sp?.features ?? []).map((x) => ({ key: rowKey(), ...x })),
  );
  const reasons = useRows<ReasonDraft>(
    () => ({ key: rowKey(), text: '' }),
    (sp?.reasons ?? []).map((text) => ({ key: rowKey(), text })),
  );
  const faq = useRows<FaqDraft>(
    () => ({ key: rowKey(), question: '', answer: '' }),
    (sp?.faq ?? []).map((x) => ({ key: rowKey(), ...x })),
  );
  const [shippingPolicy, setShippingPolicy] = useState(sp?.shippingPolicy ?? '');
  const [returnPolicy, setReturnPolicy] = useState(sp?.returnPolicy ?? '');

  const [dims, setDims] = useState({
    weight: dimStr(existing?.shipping?.weight),
    length: dimStr(existing?.shipping?.length),
    width: dimStr(existing?.shipping?.width),
    height: dimStr(existing?.shipping?.height),
  });

  const [category, setCategory] = useState(existing?.category ?? '');
  const [customCategory, setCustomCategory] = useState('');
  const [published, setPublished] = useState(existing ? existing.status !== 'draft' : true);

  // Free image previews when leaving the page.
  const imagesRef = useRef(images);
  imagesRef.current = images;
  useEffect(() => () => imagesRef.current.forEach((u) => u.startsWith('blob:') && URL.revokeObjectURL(u)), []);

  const updateMain = (k: number, patch: Partial<MainVariantDraft>) => setMains((m) => m.map((x) => (x.key === k ? { ...x, ...patch } : x)));
  const updateSub = (mk: number, sk: number, patch: Partial<SubVariantDraft>) =>
    setMains((m) => m.map((x) => (x.key === mk ? { ...x, subs: x.subs.map((s) => (s.key === sk ? { ...s, ...patch } : s)) } : x)));

  // A typed new category wins over the picked one.
  const finalCategory = customCategory.trim() || category;

  const save = async (): Promise<{ errors: FieldErrors; failed?: string }> => {
    const values: ProductFormValues = {
      name,
      code,
      description,
      images,
      hasVariants,
      mains,
      single,
      subtitle,
      shortDescription,
      seoTitle,
      seoDescription,
      keywords,
      features: features.rows,
      reasons: reasons.rows,
      faq: faq.rows,
      shippingPolicy,
      returnPolicy,
      dims,
      category: finalCategory,
      published,
    };
    const errors = validateProduct(values);
    if (Object.keys(errors).length) return { errors };
    const product = buildProduct(editId ?? `p_${Date.now()}`, values);
    const failed = (await ensureCategory(finalCategory)) ?? (await saveProduct(editId, product));
    return { errors: {}, failed };
  };

  return {
    existing,
    name,
    setName,
    code,
    setCode,
    description,
    setDescription,
    images,
    setImages,
    hasVariants,
    setHasVariants,
    mains,
    setMains,
    updateMain,
    updateSub,
    single,
    setSingle,
    subtitle,
    setSubtitle,
    shortDescription,
    setShortDescription,
    keywords,
    setKeywords,
    seoTitle,
    setSeoTitle,
    seoDescription,
    setSeoDescription,
    features,
    reasons,
    faq,
    shippingPolicy,
    setShippingPolicy,
    returnPolicy,
    setReturnPolicy,
    dims,
    setDims,
    category,
    setCategory,
    customCategory,
    setCustomCategory,
    published,
    setPublished,
    save,
  };
}

export type ProductForm = ReturnType<typeof useProductForm>;
