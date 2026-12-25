import writeXlsxFile from 'write-excel-file/browser';

/**
 * CoCo Orders' own Excel file for adding products: exactly the fields of the add-product page, no
 * more and no less (owner, 2026-12-25). A field added to that page is added here too.
 */
export const COLUMNS = {
  name: 'اسم المنتج',
  category: 'التصنيف',
  price: 'سعر البيع',
  stock: 'المخزون',
  compareAt: 'السعر قبل الخصم',
  cost: 'سعر الشراء',
  variant: 'المتغير',
  subVariant: 'المتغير الفرعي',
  variantSku: 'كود المتغير',
  variantPicture: 'رابط صورة المتغير',
  code: 'كود المنتج',
  description: 'الوصف',
  pictures: 'روابط الصور',
  subtitle: 'سطر تحت الاسم',
  shortDescription: 'وصف مختصر',
  keywords: 'كلمات البحث',
  features: 'مميزات المنتج',
  reasons: 'لماذا تشتري هذا المنتج؟',
  faq: 'الأسئلة الشائعة',
  shippingPolicy: 'سياسة الشحن',
  returnPolicy: 'سياسة الاستبدال والاسترجاع',
  seoTitle: 'عنوان المنتج في جوجل',
  seoDescription: 'وصف المنتج في جوجل',
  weight: 'الوزن (جرام)',
  length: 'الطول (سم)',
  width: 'العرض (سم)',
  height: 'الارتفاع (سم)',
  status: 'حالة النشر',
} as const;

export type ColumnKey = keyof typeof COLUMNS;

const KEYS = Object.keys(COLUMNS) as ColumnKey[];
const REQUIRED: ColumnKey[] = ['name', 'category', 'price', 'stock'];

export const TEMPLATE_HEADERS = KEYS.map((k) => COLUMNS[k]);

const HELP: Record<ColumnKey, string> = {
  name: 'اسم المنتج كما يظهر لعميلك.',
  category: 'مثل: ملابس رجالي. التصنيف غير الموجود يُضاف تلقائيًا.',
  price: 'السعر الذي يدفعه العميل، بالجنيه.',
  stock: 'عدد القطع المتاحة. اكتب 0 إذا نفد.',
  compareAt: 'يظهر مشطوبًا، ويجب أن يكون أكبر من سعر البيع.',
  cost: 'لحساب الأرباح، ولا يظهر للعملاء.',
  variant: 'مثل اللون. اتركه فارغًا إذا كان المنتج بلا متغيرات. لكل متغير سطر، واكتب بيانات المنتج في سطره الأول فقط.',
  subVariant: 'مثل المقاس داخل اللون.',
  variantSku: 'يُنشأ تلقائيًا إذا تركته فارغًا.',
  variantPicture: 'رابط صورة هذا المتغير.',
  code: 'يُنشأ تلقائيًا إذا تركته فارغًا.',
  description: 'الوصف الكامل للمنتج.',
  pictures: 'حتى 10 روابط، كل رابط في سطر داخل الخلية (Alt + Enter). تُنسخ الصور إلى متجرك.',
  subtitle: 'سطر قصير تحت الاسم.',
  shortDescription: 'سطر أو سطران قبل السعر.',
  keywords: 'افصل بينها بفاصلة.',
  features: 'كل ميزة في سطر داخل الخلية: العنوان: الشرح.',
  reasons: 'كل سبب في سطر داخل الخلية.',
  faq: 'كل سؤال في سطر داخل الخلية: السؤال؟ الإجابة.',
  shippingPolicy: 'إذا تركتها فارغة تظهر سياسة متجرك العامة.',
  returnPolicy: 'إذا تركتها فارغة تظهر سياسة متجرك العامة.',
  seoTitle: 'إذا تركته فارغًا يظهر اسم المنتج.',
  seoDescription: 'إذا تركته فارغًا يظهر الوصف المختصر.',
  weight: 'رقم بالجرام.',
  length: 'رقم بالسنتيمتر.',
  width: 'رقم بالسنتيمتر.',
  height: 'رقم بالسنتيمتر.',
  status: 'منشور أو مسودة. الخلية الفارغة تعني منشور.',
};

type Example = Partial<Record<ColumnKey, string | number>>;

export const TEMPLATE_EXAMPLE: Example[] = [
  {
    name: 'قميص قطن',
    category: 'ملابس رجالي',
    price: 450,
    stock: 10,
    compareAt: 550,
    cost: 250,
    variant: 'أبيض',
    subVariant: 'L',
    description: 'قميص قطن مصري.',
    pictures: 'https://example.com/shirt-1.jpg\nhttps://example.com/shirt-2.jpg',
    keywords: 'قميص، قطن، رجالي',
    features: 'خامة قطن: ناعمة وتسمح بمرور الهواء\nغسيل سهل: في الغسالة على 30 درجة',
    faq: 'هل ينكمش بعد الغسيل؟ لا، القماش معالج.',
    weight: 300,
    status: 'منشور',
  },
  { price: 450, stock: 6, compareAt: 550, cost: 250, variant: 'أبيض', subVariant: 'XL' },
  { price: 470, stock: 4, cost: 250, variant: 'أسود', subVariant: 'L' },
  { name: 'محفظة جلد', category: 'إكسسوارات', price: 300, stock: 20, cost: 150 },
];

/** The template: a sheet to fill, one that explains each column, and one with filled examples. */
export async function productTemplate(): Promise<Blob> {
  const head = KEYS.map((k) => ({ value: REQUIRED.includes(k) ? `${COLUMNS[k]} *` : COLUMNS[k], fontWeight: 'bold' as const }));
  const columns = KEYS.map(() => ({ width: 22 }));
  return writeXlsxFile([
    { data: [head], sheet: 'المنتجات', columns, stickyRowsCount: 1, rightToLeft: true },
    {
      data: [
        [
          { value: 'العمود', fontWeight: 'bold' as const },
          { value: 'مطلوب', fontWeight: 'bold' as const },
          { value: 'ماذا تكتب فيه', fontWeight: 'bold' as const },
        ],
        ...KEYS.map((k) => [COLUMNS[k], REQUIRED.includes(k) ? 'نعم' : 'لا', HELP[k]]),
      ],
      sheet: 'شرح الأعمدة',
      columns: [{ width: 28 }, { width: 10 }, { width: 90 }],
      stickyRowsCount: 1,
      rightToLeft: true,
    },
    { data: [head, ...TEMPLATE_EXAMPLE.map((row) => KEYS.map((k) => row[k] ?? null))], sheet: 'مثال', columns, stickyRowsCount: 1, rightToLeft: true },
  ]).toBlob();
}
