import type { FieldErrors } from '@/components/common/form';
import type { Product, ProductVariant } from '@/lib/products-data';

/** Price and stock fields as typed by the merchant (strings until saved). */
export interface PriceDraft {
  price: string;
  compareAt: string;
  cost: string;
  stock: string;
  /** The saved variant this row edits: its id (a renamed variant stays the same one for its orders) and the stock the page opened with. */
  saved?: { id: string; stock: string };
}

/** A sub-variant (for example a size) inside a main variant. */
export interface SubVariantDraft extends PriceDraft {
  key: number;
  name: string;
  sku: string;
}

/** A main variant (for example a color) with its image and sub-variants. */
export interface MainVariantDraft {
  key: number;
  name: string;
  sku: string;
  image?: string;
  subs: SubVariantDraft[];
}

export interface FeatureDraft {
  key: number;
  icon: string;
  title: string;
  text: string;
}
export interface ReasonDraft {
  key: number;
  text: string;
}
export interface FaqDraft {
  key: number;
  question: string;
  answer: string;
}

let nextKey = 1;
/** Stable React key for a new draft row. */
export const rowKey = () => nextKey++;

export const newSub = (): SubVariantDraft => ({ key: rowKey(), name: '', sku: '', price: '', compareAt: '', cost: '', stock: '' });
export const newMain = (): MainVariantDraft => ({ key: rowKey(), name: '', sku: '', subs: [newSub()] });

/** Generated SKU of the i-th main variant when the merchant leaves it empty. */
export const autoMainSku = (code: string, i: number) => `${code}-${i + 1}`;
/** Generated SKU of a sub-variant: the main variant's SKU plus its position. */
export const autoSubSku = (code: string, main: MainVariantDraft, i: number, j: number) => `${main.sku.trim() || autoMainSku(code, i)}-${j + 1}`;
/** Total stock of a main variant (sum of its sub-variants). */
export const mainStock = (m: MainVariantDraft) => m.subs.reduce((s, x) => s + (Number(x.stock) || 0), 0);

/**
 * Turns a saved product back into main variants with sub-variants for editing.
 * Saved variant names are "main / sub"; a main variant with one unnamed sub is saved under the main name.
 */
export const mainsFromProduct = (p: Product): MainVariantDraft[] => {
  const groups = new Map<string, MainVariantDraft>();
  p.variants.forEach((v) => {
    const [mainName, ...rest] = v.name.split(' / ');
    const subName = rest.join(' / ');
    const skuParts = v.sku.split('-');
    let main = groups.get(mainName);
    if (!main) {
      main = { key: rowKey(), name: mainName, sku: skuParts.length > 1 ? skuParts.slice(0, -1).join('-') : '', image: v.image, subs: [] };
      groups.set(mainName, main);
    }
    main.subs.push({
      key: rowKey(),
      name: subName,
      sku: v.sku,
      price: String(v.price),
      compareAt: v.compareAtPrice?.toString() ?? '',
      cost: v.costPrice?.toString() ?? '',
      stock: String(v.stock),
      saved: { id: v.id, stock: String(v.stock) },
    });
  });
  return [...groups.values()];
};

/** Everything the product form holds, in the shape typed by the merchant. */
export interface ProductFormValues {
  name: string;
  code: string;
  description: string;
  images: string[];
  hasVariants: boolean;
  mains: MainVariantDraft[];
  single: PriceDraft;
  subtitle: string;
  shortDescription: string;
  keywords: string;
  seoTitle: string;
  seoDescription: string;
  features: FeatureDraft[];
  reasons: ReasonDraft[];
  faq: FaqDraft[];
  shippingPolicy: string;
  returnPolicy: string;
  dims: { weight: string; length: string; width: string; height: string };
  category: string;
  published: boolean;
}

/** Error per field (first problem only); empty when the product can be saved. */
export const validateProduct = (v: ProductFormValues): FieldErrors => {
  const list: FieldErrors = {};
  if (!v.name.trim()) list.name ??= 'اكتب اسم المنتج.';
  if (!v.code.trim()) list.code ??= 'اكتب كود المنتج أو ولّد كودًا جديدًا.';
  if (!v.category) list.category ??= 'اختر تصنيف المنتج أو اكتب تصنيفًا جديدًا.';
  if (v.hasVariants) {
    v.mains.forEach((m, i) => {
      if (!m.name.trim()) list.variants ??= `اكتب اسم المتغير ${i + 1}.`;
      m.subs.forEach((s, j) => {
        const label = `المتغير الفرعي ${j + 1} في المتغير ${i + 1}`;
        if (!s.name.trim() && m.subs.length > 1) list.variants ??= `اكتب اسم ${label}.`;
        if (!(Number(s.price) > 0)) list.variants ??= `اكتب سعر بيع ${label}.`;
        if (s.compareAt !== '' && !(Number(s.compareAt) > Number(s.price))) list.variants ??= `السعر قبل الخصم في ${label} يجب أن يكون أكبر من سعر البيع.`;
        if (s.stock === '') list.variants ??= `اكتب مخزون ${label}.`;
      });
    });
    const skus = v.mains.flatMap((m, i) => m.subs.map((s, j) => s.sku.trim() || autoSubSku(v.code, m, i, j)));
    if (new Set(skus).size !== skus.length) list.variants ??= 'أكواد المتغيرات (SKU) يجب ألا تتكرر.';
    const names = v.mains.flatMap((m) => m.subs.map((s) => (s.name.trim() ? `${m.name.trim()} / ${s.name.trim()}` : m.name.trim())));
    if (new Set(names).size !== names.length) list.variants ??= 'أسماء المتغيرات يجب ألا تتكرر.';
  } else {
    if (!(Number(v.single.price) > 0)) list.price ??= 'اكتب سعر بيع المنتج.';
    if (v.single.compareAt !== '' && !(Number(v.single.compareAt) > Number(v.single.price))) list.price ??= 'السعر قبل الخصم يجب أن يكون أكبر من سعر البيع.';
    if (v.single.stock === '') list.stock ??= 'اكتب مخزون المنتج.';
  }
  return list;
};

/** An untouched quantity is not written: orders may have taken pieces since the page was opened. */
const keepStock = (d: PriceDraft) => (d.saved && d.saved.stock === d.stock ? { keepStock: true } : {});

const optionalNumber = (v: string) => (v === '' ? undefined : Number(v));

/** Builds the product record to save from valid form values. */
export const buildProduct = (id: string, v: ProductFormValues): Product => {
  const productCode = v.code.trim();

  const variants: ProductVariant[] = v.hasVariants
    ? v.mains.flatMap((m, i) =>
        m.subs.map((s, j) => ({
          id: s.saved?.id ?? `${id}_v${i + 1}_${j + 1}`,
          name: s.name.trim() ? `${m.name.trim()} / ${s.name.trim()}` : m.name.trim(),
          sku: s.sku.trim() || autoSubSku(v.code, m, i, j),
          price: Number(s.price),
          compareAtPrice: optionalNumber(s.compareAt),
          costPrice: optionalNumber(s.cost),
          stock: Math.floor(Number(s.stock)),
          ...keepStock(s),
          image: m.image,
        })),
      )
    : [
        {
          id: v.single.saved?.id ?? `${id}_v1`,
          name: 'أساسي',
          sku: productCode,
          price: Number(v.single.price),
          compareAtPrice: optionalNumber(v.single.compareAt),
          costPrice: optionalNumber(v.single.cost),
          stock: Math.floor(Number(v.single.stock)),
          ...keepStock(v.single),
        },
      ];

  return {
    id,
    name: v.name.trim(),
    code: productCode,
    category: v.category,
    description: v.description.trim() || undefined,
    images: v.images,
    image: v.images[0],
    hasVariants: v.hasVariants,
    variants,
    status: v.published ? 'published' : 'draft',
    storePage: {
      subtitle: v.subtitle.trim() || undefined,
      shortDescription: v.shortDescription.trim() || undefined,
      seoTitle: v.seoTitle.trim() || undefined,
      seoDescription: v.seoDescription.trim() || undefined,
      keywords: v.keywords
        .split(/[,،]/)
        .map((k) => k.trim())
        .filter(Boolean),
      features: v.features.filter((f) => f.title.trim()).map(({ icon, title, text }) => ({ icon, title: title.trim(), text: text.trim() })),
      reasons: v.reasons.map((r) => r.text.trim()).filter(Boolean),
      faq: v.faq.filter((q) => q.question.trim()).map(({ question, answer }) => ({ question: question.trim(), answer: answer.trim() })),
      shippingPolicy: v.shippingPolicy.trim() || undefined,
      returnPolicy: v.returnPolicy.trim() || undefined,
    },
    shipping: {
      weight: optionalNumber(v.dims.weight),
      length: optionalNumber(v.dims.length),
      width: optionalNumber(v.dims.width),
      height: optionalNumber(v.dims.height),
    },
  };
};
