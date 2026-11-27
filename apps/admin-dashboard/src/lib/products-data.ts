/**
 * Sample product catalog, shared by the products page and the create-order page.
 * Replace with API data when the backend is connected.
 */

export interface ProductVariant {
  id: string
  name: string
  sku: string
  price: number
  stock: number
  image?: string
  /** Price before discount, shown struck through in the store. */
  compareAtPrice?: number
  /** Purchase cost, for profit reports. Never shown to customers. */
  costPrice?: number
}

export interface ProductFeature {
  icon: string
  title: string
  text: string
}

/** Optional content shown on the product page in the store. */
export interface ProductStorePage {
  subtitle?: string
  shortDescription?: string
  keywords?: string[]
  features?: ProductFeature[]
  reasons?: string[]
  faq?: { question: string; answer: string }[]
  shippingPolicy?: string
  returnPolicy?: string
}

export type ProductStatus = 'published' | 'draft'

export interface Product {
  id: string
  /** Its number in the unified numbering (CU-1001, PR-1001, ...), given by the API. */
  number?: string
  name: string
  code: string
  category: string
  image?: string
  variants: ProductVariant[]
  description?: string
  images?: string[]
  status?: ProductStatus
  /** False when the product is sold as one item without colors or sizes. */
  hasVariants?: boolean
  storePage?: ProductStorePage
  /** Weight in grams and size in centimeters, for shipping cost. */
  shipping?: { weight?: number; length?: number; width?: number; height?: number }
}

export const PRODUCT_CATEGORIES = ['ملابس رجالي', 'ملابس حريمي', 'ملابس أطفال', 'أحذية', 'إكسسوارات', 'عطور', 'حقائب'] as const

/** Stock at or below this number counts as low. */
export const LOW_STOCK_LIMIT = 5

const v = (id: string, name: string, sku: string, price: number, stock: number, costPrice: number, compareAtPrice?: number): ProductVariant => ({ id, name, sku, price, stock, costPrice, compareAtPrice })

/**
 * Sample catalog covering every case: many variants, one variant, on sale, low stock, out of stock,
 * drafts, and products with store-page content. Stock numbers are what is available after the
 * sample orders that hold stock.
 */
export const INITIAL_PRODUCTS: Product[] = [
  {
    id: 'p1', name: 'طقم كتان كاجوال', code: 'LIN-SET-01', category: 'ملابس رجالي', status: 'published', hasVariants: true,
    description: 'طقم كتان خفيف من قطعتين، مناسب للصيف والخروجات.',
    shipping: { weight: 600, length: 35, width: 28, height: 6 },
    storePage: { subtitle: 'خفيف ومريح طوال اليوم', keywords: ['كتان', 'صيفي'], returnPolicy: 'استبدال أو استرجاع خلال 14 يومًا.' },
    variants: [v('p1v1', 'بيج / M', 'LIN-SET-01-BG-M', 520, 14, 260, 650), v('p1v2', 'بيج / L', 'LIN-SET-01-BG-L', 520, 9, 260), v('p1v3', 'أبيض / L', 'LIN-SET-01-WH-L', 540, 3, 270), v('p1v4', 'أبيض / XL', 'LIN-SET-01-WH-XL', 540, 0, 270)],
  },
  {
    id: 'p2', name: 'حذاء جلد كاجوال', code: 'SHO-LTH-02', category: 'أحذية', status: 'published', hasVariants: true,
    shipping: { weight: 1100, length: 33, width: 22, height: 13 },
    variants: [v('p2v1', 'بني / 42', 'SHO-LTH-02-BR-42', 330, 6, 180), v('p2v2', 'بني / 43', 'SHO-LTH-02-BR-43', 330, 0, 180), v('p2v3', 'أسود / 43', 'SHO-LTH-02-BK-43', 350, 4, 190), v('p2v4', 'أسود / 44', 'SHO-LTH-02-BK-44', 350, 2, 190)],
  },
  {
    id: 'p3', name: 'فستان مخمل مطرز', code: 'DRS-VLV-03', category: 'ملابس حريمي', status: 'published', hasVariants: true,
    description: 'فستان سهرة من المخمل بتطريز يدوي.',
    variants: [v('p3v1', 'أسود / M', 'DRS-VLV-03-BK-M', 2150, 2, 1100), v('p3v2', 'نبيتي / L', 'DRS-VLV-03-WN-L', 2150, 1, 1100), v('p3v3', 'كحلي / M', 'DRS-VLV-03-NV-M', 2250, 4, 1150)],
  },
  {
    id: 'p4', name: 'ساعة يد أوتوماتيك', code: 'WAT-AUT-04', category: 'إكسسوارات', status: 'published', hasVariants: true,
    variants: [v('p4v1', 'فضي', 'WAT-AUT-04-SL', 360, 22, 170, 450), v('p4v2', 'ذهبي', 'WAT-AUT-04-GD', 390, 11, 185)],
  },
  {
    id: 'p5', name: 'عطر فرنسي رجالي', code: 'PRF-MEN-05', category: 'عطور', status: 'published', hasVariants: true,
    variants: [v('p5v1', '50 مل', 'PRF-MEN-05-50', 320, 8, 150), v('p5v2', '100 مل', 'PRF-MEN-05-100', 520, 0, 300)],
  },
  {
    id: 'p6', name: 'نظارة شمسية بولارايزد', code: 'SUN-POL-06', category: 'إكسسوارات', status: 'published', hasVariants: true,
    variants: [v('p6v1', 'أسود', 'SUN-POL-06-BK', 690, 18, 350, 850), v('p6v2', 'بني', 'SUN-POL-06-BR', 690, 7, 350)],
  },
  {
    id: 'p7', name: 'حقيبة ظهر ذكية', code: 'BAG-SMT-07', category: 'حقائب', status: 'published', hasVariants: true,
    variants: [v('p7v1', 'رمادي', 'BAG-SMT-07-GR', 310, 25, 140), v('p7v2', 'أسود', 'BAG-SMT-07-BK', 310, 30, 140)],
  },
  {
    id: 'p8', name: 'قميص قطن أكسفورد', code: 'SHR-OXF-08', category: 'ملابس رجالي', status: 'published', hasVariants: true,
    variants: [v('p8v1', 'أزرق / M', 'SHR-OXF-08-BL-M', 280, 4, 120), v('p8v2', 'أبيض / L', 'SHR-OXF-08-WH-L', 280, 12, 120), v('p8v3', 'وردي / XL', 'SHR-OXF-08-PK-XL', 290, 5, 125)],
  },
  {
    id: 'p9', name: 'عباية كريب سادة', code: 'ABY-CRP-09', category: 'ملابس حريمي', status: 'published', hasVariants: true,
    variants: [v('p9v1', 'أسود / 54', 'ABY-CRP-09-BK-54', 890, 10, 420), v('p9v2', 'أسود / 56', 'ABY-CRP-09-BK-56', 890, 6, 420), v('p9v3', 'رمادي / 54', 'ABY-CRP-09-GR-54', 920, 3, 440)],
  },
  {
    id: 'p10', name: 'طقم أطفال قطن', code: 'KID-SET-10', category: 'ملابس أطفال', status: 'published', hasVariants: true,
    variants: [v('p10v1', 'أزرق / 4 سنوات', 'KID-SET-10-BL-4', 260, 15, 110), v('p10v2', 'أزرق / 6 سنوات', 'KID-SET-10-BL-6', 260, 9, 110), v('p10v3', 'أصفر / 4 سنوات', 'KID-SET-10-YL-4', 260, 0, 110)],
  },
  {
    id: 'p11', name: 'محفظة جلد طبيعي', code: 'WAL-LTH-11', category: 'إكسسوارات', status: 'published', hasVariants: false,
    variants: [v('p11v1', 'قياسي', 'WAL-LTH-11', 240, 40, 95)],
  },
  {
    id: 'p12', name: 'شنطة يد حريمي', code: 'BAG-HND-12', category: 'حقائب', status: 'draft', hasVariants: true,
    description: 'منتج جديد لم يُنشر بعد.',
    variants: [v('p12v1', 'بيج', 'BAG-HND-12-BG', 750, 12, 360), v('p12v2', 'أسود', 'BAG-HND-12-BK', 750, 0, 360)],
  },
  {
    id: 'p13', name: 'عطر عود شرقي', code: 'PRF-OUD-13', category: 'عطور', status: 'draft', hasVariants: false,
    variants: [v('p13v1', '75 مل', 'PRF-OUD-13-75', 980, 0, 470)],
  },
]

export const productStock = (p: Product) => p.variants.reduce((s, x) => s + x.stock, 0)

export const productPriceRange = (p: Product) => {
  const prices = p.variants.map((x) => x.price)
  return { min: Math.min(...prices), max: Math.max(...prices) }
}

export type StockStatus = 'in_stock' | 'low_stock' | 'out_of_stock'

export const STOCK_STATUSES: { id: StockStatus; label: string }[] = [
  { id: 'in_stock', label: 'متوفر' },
  { id: 'low_stock', label: 'مخزون منخفض' },
  { id: 'out_of_stock', label: 'نفد المخزون' },
]

export const stockStatusOf = (stock: number): StockStatus =>
  stock <= 0 ? 'out_of_stock' : stock <= LOW_STOCK_LIMIT ? 'low_stock' : 'in_stock'

export const STOCK_TEXT_COLOR: Record<StockStatus, string> = {
  in_stock: 'text-[#1E2022]',
  low_stock: 'text-amber-600',
  out_of_stock: 'text-rose-600',
}

/** Generates a product code such as PRD-7K2QX. */
export const generateProductCode = () =>
  'PRD-' + Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('')
