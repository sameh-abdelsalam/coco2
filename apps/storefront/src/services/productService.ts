import { WebsiteProduct } from '../data/products';
import { pb } from './pocketbase';

export interface SystemProductVariant {
  id: string;
  businessId?: string;
  productId: string;
  title: string;
  sku: string;
  barcode?: string;
  options: Record<string, string>;
  price: number;
  compareAtPrice?: number;
  costPrice: number;
  inventoryQuantity: number;
  reservedQuantity?: number;
  allowBackorder?: boolean;
  manageInventory?: boolean;
  weight?: number;
}

export interface SystemProductOption {
  id: string;
  title: string;
  values: string[];
}

export interface SystemProduct {
  id: string;
  businessId?: string;
  title: string;
  subtitle?: string;
  description?: string;
  shortDescription?: string;
  handle: string;
  status: 'draft' | 'published' | 'active' | 'archived';
  thumbnail: string;
  images: string[];
  categoryIds?: string[];
  material?: string;
  originCountry?: string;
  weight?: number;
  discountable?: boolean;
  tags?: string[];
  options: SystemProductOption[];
  variants: SystemProductVariant[];
  price?: number;
  compareAtPrice?: number;
  costPrice?: number;
  stock?: number;
  sku?: string;
  availability?: string;
  benefits?: { icon: string; title: string; desc: string }[];
  whyProduct?: { title: string; desc: string }[];
  faqs?: { question: string; answer: string }[];
  shippingPolicy?: string;
  returnPolicy?: string;
  totalSales?: number;
  createdAt?: string;
  updatedAt?: string;
}

const STORAGE_KEY_PRODUCTS = 'clothing_brand_products_v4';

const DEFAULT_BENEFITS = [
  { icon: 'Truck', title: 'شحن سريع', desc: 'توصيل لجميع المحافظات خلال 24 - 48 ساعة' },
  { icon: 'ShieldCheck', title: 'معاينة عند الاستلام', desc: 'افحص واختبر السيارة قبل الدفع للمندوب' },
  { icon: 'CreditCard', title: 'دفع آمن', desc: 'دفع عند الاستلام أو بالمحفظة الإلكترونية' },
  { icon: 'Award', title: 'ضمان الجودة', desc: 'سيارات ومكونات معتمدة ومقاومة للصدمات' },
];

const DEFAULT_WHY_POINTS = [
  { title: 'سرعة وقوة فائقة', desc: 'محرك عالي الأداء مع سرعات تصل حتى 50 كم/س' },
  { title: 'تحكم 2.4GHz', desc: 'مدى تحكم واسع وبدون تداخل إشارات مع السيارات الأخرى' },
  { title: 'بطاريات قابلة للشحن', desc: 'تأتي مع شواحن سريعة وبطاريات ليثيوم عالية السعة' },
  { title: 'هيكل مقاوم للصدمات', desc: 'تصميم متين يضمن أعلى مستويات التحمل في الطرق الوعرة' },
];

const DEFAULT_FAQS = [
  { question: 'كيف أختار السيارة المناسبة؟', answer: 'استعرض الفئات حسب مكان اللعب: دريفت للطرق الملساء، رالي للطرق الوعرة، ومانستر للقفز.' },
  { question: 'كم مدة تشغيل البطارية؟', answer: 'تعمل البطارية من 20 إلى 35 دقيقة تشغيل مستمر ويأتي معها شاحن USB سريع.' },
  { question: 'ما هي طريقة الاستبدال؟', answer: 'تواصل معنا عبر الواتساب خلال 14 يوم من الاستلام بشرط التغليف الأصلي.' },
  { question: 'هل يمكن الدفع بـ فودافون كاش؟', answer: 'نعم متاح عبر الدفع بالمحفظة الإلكترونية مع التحقق التلقائي.' },
];

const parseJsonField = (val: any, fallback: any = []) => {
  if (!val) return fallback;
  if (typeof val === 'object') return val;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val);
    } catch (e) {
      return fallback;
    }
  }
  return fallback;
};

export function parseSystemProductRecord(pb: any): SystemProduct {
  let meta: any = {};
  if (pb.short_description) {
    try {
      if (typeof pb.short_description === 'string' && pb.short_description.trim().startsWith('{')) {
        meta = JSON.parse(pb.short_description);
      }
    } catch (e) {
      // ignore non-json short_description
    }
  }

  const rawImages = parseJsonField(pb.images, []);
  const thumbnail = String(pb.thumbnail || (rawImages.length > 0 ? rawImages[0] : ''));

  const parsedOptions = (pb.options && Array.isArray(pb.options) && pb.options.length > 0)
    ? pb.options
    : (meta.options || []);

  const parsedVariants = (pb.variants && Array.isArray(pb.variants) && pb.variants.length > 0)
    ? pb.variants
    : (meta.variants || []);

  return {
    id: String(pb.id || ''),
    businessId: pb.business_id || pb.businessId || undefined,
    title: String(pb.title || pb.name || 'منتج'),
    subtitle: pb.subtitle ? String(pb.subtitle) : undefined,
    description: pb.description ? String(pb.description) : '',
    shortDescription: pb.short_description ? String(pb.short_description) : '',
    handle: String(pb.handle || pb.slug || pb.id || ''),
    status: pb.status || 'published',
    thumbnail,
    images: Array.isArray(rawImages) ? rawImages : [thumbnail],
    categoryIds: parseJsonField(pb.categoryIds || pb.category_ids, []),
    material: pb.material ? String(pb.material) : '100% قطن مصري',
    originCountry: pb.origin_country || pb.originCountry ? String(pb.origin_country || pb.originCountry) : 'مصر',
    weight: pb.weight ? Number(pb.weight) : 300,
    discountable: pb.discountable !== false,
    tags: parseJsonField(pb.tags, ['Oversized', 'Summer']),
    options: parsedOptions,
    variants: parsedVariants,
    price: pb.price !== undefined ? Number(pb.price) : (parsedVariants[0]?.price ? Number(parsedVariants[0].price) : undefined),
    compareAtPrice: pb.compare_at_price !== undefined && pb.compare_at_price !== null ? Number(pb.compare_at_price) : (parsedVariants[0]?.compareAtPrice !== undefined ? Number(parsedVariants[0].compareAtPrice) : undefined),
    costPrice: pb.cost_price !== undefined ? Number(pb.cost_price) : undefined,
    stock: pb.stock !== undefined ? Number(pb.stock) : (pb.inventoryQuantity !== undefined ? Number(pb.inventoryQuantity) : 0),
    sku: pb.sku ? String(pb.sku) : (parsedVariants[0]?.sku ? String(parsedVariants[0].sku) : undefined),
    availability: pb.availability ? String(pb.availability) : undefined,
    benefits: meta.benefits || parseJsonField(pb.benefits, []),
    whyProduct: meta.whyProduct || meta.whyPoints || parseJsonField(pb.whyProduct || pb.whyPoints, []),
    faqs: meta.faqs || parseJsonField(pb.faqs, []),
    shippingPolicy: pb.shipping_policy || pb.shippingPolicy ? String(pb.shipping_policy || pb.shippingPolicy) : undefined,
    returnPolicy: pb.return_policy || pb.returnPolicy ? String(pb.return_policy || pb.returnPolicy) : undefined,
    totalSales: Number(pb.totalSales || pb.total_sales || 0),
    createdAt: String(pb.created_at || pb.created || new Date().toISOString()),
    updatedAt: String(pb.updated_at || pb.updated || new Date().toISOString()),
  };
}

export function mapSystemProductToWebsiteProduct(sp: SystemProduct): WebsiteProduct {
  const rawImages = Array.isArray(sp.images) ? sp.images : [];
  const allImages = [sp.thumbnail, ...rawImages].filter((img): img is string => typeof img === 'string' && Boolean(img.trim()));
  const uniqueImages = Array.from(new Set(allImages));

  let sizes: string[] = [];
  let colors: { name: string; hex: string; bgClass?: string }[] = [];
  let colorNames: string[] = [];

  const rawVariants: SystemProductVariant[] = Array.isArray(sp.variants) ? sp.variants : [];

  if (rawVariants.length > 0) {
    rawVariants.forEach((v) => {
      const opts = v.options || {};
      Object.entries(opts).forEach(([k, val]) => {
        if (!val) return;
        const lowerK = k.toLowerCase();
        if (lowerK.includes('size') || lowerK.includes('مقاس')) {
          sizes.push(String(val).trim());
        } else if (lowerK.includes('color') || lowerK.includes('لون')) {
          colorNames.push(String(val).trim());
        }
      });
    });
  }

  if (Array.isArray(sp.options)) {
    sp.options.forEach((opt) => {
      const lowerTitle = (opt.title || '').toLowerCase();
      if ((lowerTitle.includes('size') || lowerTitle.includes('مقاس')) && Array.isArray(opt.values)) {
        sizes.push(...opt.values);
      }
      if ((lowerTitle.includes('color') || lowerTitle.includes('لون')) && Array.isArray(opt.values)) {
        colorNames.push(...opt.values);
      }
    });
  }

  sizes = Array.from(new Set(sizes)).filter(Boolean);
  colorNames = Array.from(new Set(colorNames)).filter(Boolean);

  if (colorNames.length > 0) {
    const COLOR_HEX_MAP: Record<string, string> = {
      'أسود': '#000000',
      'أبيض': '#FFFFFF',
      'رمادي': '#6B7280',
      'أحمر': '#EF4444',
      'أزرق': '#3B82F6',
      'كحلي': '#1E3A8A',
      'زيتي': '#365314',
      'زيتوني': '#365314',
      'بيج': '#F5F5DC',
      'بني': '#78350F',
      'أصفر': '#F59E0B',
      'اخضر': '#10B981',
      'أخضر': '#10B981',
      'Black': '#000000',
      'White': '#FFFFFF',
    };
    colors = colorNames.map((name) => ({
      name,
      hex: COLOR_HEX_MAP[name] || '#94A3B8',
    }));
  }

  const firstVar = rawVariants[0];
  const effectivePrice = firstVar && typeof firstVar.price === 'number'
    ? firstVar.price
    : (typeof sp.price === 'number' ? sp.price : 1450);

  const effectiveComparePrice = firstVar && firstVar.compareAtPrice !== undefined
    ? firstVar.compareAtPrice
    : (sp.compareAtPrice !== undefined ? sp.compareAtPrice : effectivePrice + 350);

  const totalStock = rawVariants.length > 0
    ? rawVariants.reduce((acc, v) => acc + (v.inventoryQuantity || 0), 0)
    : (sp.stock !== undefined ? sp.stock : 20);

  return {
    id: sp.id,
    title: sp.title,
    name: sp.title,
    subtitle: sp.subtitle,
    categoryIds: sp.categoryIds || [],
    category: sp.categoryIds && sp.categoryIds.includes('cat-drift') ? 'سيارات دريفت وسباقات' : (sp.categoryIds && sp.categoryIds.includes('cat-offroad') ? 'سيارات الطرق الوعرة والراليات' : 'شاحنات مانستر ووحوش السحاب'),
    price: effectivePrice,
    originalPrice: effectiveComparePrice,
    discount: effectiveComparePrice && effectiveComparePrice > effectivePrice
      ? Math.round(((effectiveComparePrice - effectivePrice) / effectiveComparePrice) * 100)
      : undefined,
    description: sp.description || 'سيارة لاسلكية ممتازة عالية الأداء مع ريموت كونترول وبطارية قابلة للشحن.',
    images: uniqueImages.length > 0 ? uniqueImages : [sp.thumbnail || '/images/574577017_122175993854461388_4896917555204571284_n.jpg'],
    sizes: sizes.length > 0 ? sizes : ['قياسي (Standard)'],
    colors: colors.length > 0 ? colors : [
      { name: 'أحمر', hex: '#EF4444' },
      { name: 'أسود', hex: '#000000' },
      { name: 'أزرق', hex: '#3B82F6' },
    ],
    specifications: [],
    reviews: [],
    rating: 5.0,
    reviewsCount: 18,
    stock: totalStock,
    sku: sp.sku || (firstVar ? firstVar.sku : ''),
    availability: totalStock > 0 ? 'متاح في المخزن' : 'نفدت الكمية',
    benefits: Array.isArray(sp.benefits) && sp.benefits.length > 0 ? sp.benefits : [],
    whyProduct: Array.isArray(sp.whyProduct) && sp.whyProduct.length > 0 ? sp.whyProduct : [],
    faqs: Array.isArray(sp.faqs) && sp.faqs.length > 0 ? sp.faqs : [],
    shippingPolicy: sp.shippingPolicy || '',
    returnPolicy: sp.returnPolicy || '',
    rawSystemProduct: sp,
  };
}

export function getVariantForSelection(
  sp: SystemProduct | any,
  selectedSize?: string,
  selectedColorName?: string,
  selectedCustomOptions?: Record<string, string>
): SystemProductVariant | null {
  if (!sp) return null;

  const rawVariants: SystemProductVariant[] = Array.isArray(sp.variants)
    ? sp.variants
    : (Array.isArray(sp.rawSystemProduct?.variants) ? sp.rawSystemProduct.variants : []);

  if (rawVariants.length === 0) return null;

  const normalizeOptionValue = (val?: string) => (val ? String(val).trim().toLowerCase() : '');

  const targetSizeNorm = normalizeOptionValue(selectedSize);
  const targetColorNorm = normalizeOptionValue(selectedColorName);

  const matched = rawVariants.find((v) => {
    const opts = v.options || {};
    let sizeMatched = !targetSizeNorm;
    let colorMatched = !targetColorNorm;

    Object.entries(opts).forEach(([k, val]) => {
      const lowerK = k.toLowerCase();
      const normVal = normalizeOptionValue(String(val));
      if (lowerK.includes('size') || lowerK.includes('مقاس')) {
        if (targetSizeNorm && normVal === targetSizeNorm) sizeMatched = true;
      }
      if (lowerK.includes('color') || lowerK.includes('لون')) {
        if (targetColorNorm && normVal === targetColorNorm) colorMatched = true;
      }
    });

    return sizeMatched && colorMatched;
  });

  return matched || rawVariants[0] || null;
}

export function isVariantAvailable(
  variant: SystemProductVariant | null | undefined,
  sp?: SystemProduct | any
): { isAvailable: boolean; stock: number } {
  let isAvail = false;
  let st = 0;

  if (variant) {
    st = variant.inventoryQuantity || 0;
    if (variant.manageInventory === false || variant.allowBackorder) {
      isAvail = true;
    } else {
      isAvail = st > 0;
    }
  } else {
    st = sp?.stock !== undefined ? sp.stock : (sp?.inventoryQuantity !== undefined ? sp.inventoryQuantity : (sp?.rawSystemProduct?.stock || 0));
    isAvail = st > 0;
  }

  return { isAvailable: isAvail, stock: st };
}

let cachedSystemProducts: SystemProduct[] = [];

export async function fetchProductsFromVps(): Promise<SystemProduct[]> {
  try {
    const records = await pb.collection('products').getFullList({
      filter: 'status = "published" || status = "active"',
      sort: '-created',
      expand: 'product_variants_via_product',
    });
    if (records && records.length > 0) {
      const parsedProducts: SystemProduct[] = await Promise.all(
        records.map(async (r, idx) => {
          let variantsList: SystemProductVariant[] = [];
          try {
            const varRecords = await pb.collection('product_variants').getFullList({
              filter: `product = "${r.id}" || product_id = "${r.id}" || product = "${r.code}"`,
            });
            variantsList = varRecords.map((v) => ({
              id: v.code || v.id,
              productId: r.code || r.id,
              title: v.title || 'متغير',
              sku: v.sku || '',
              barcode: v.barcode || '',
              image: v.image ? (v.image.startsWith('http') ? v.image : pb.files.getURL(v, v.image)) : '',
              options: typeof v.options === 'string' ? JSON.parse(v.options) : (v.options || v.option_values || {}),
              price: Number(v.price || 0),
              compareAtPrice: v.compare_at_price || v.compareAtPrice ? Number(v.compare_at_price || v.compareAtPrice) : undefined,
              costPrice: Number(v.cost_price || v.costPrice || 0),
              inventoryQuantity: Number(v.inventory_quantity || v.inventoryQuantity || 0),
              reservedQuantity: Number(v.reservedQuantity || 0),
              allowBackorder: Boolean(v.allowBackorder),
              manageInventory: v.manageInventory !== false,
            }));
          } catch (e) { }

          const rawImages = Array.isArray(r.images) ? r.images : (typeof r.images === 'string' ? JSON.parse(r.images || '[]') : []);
          const thumbnail = r.thumbnail ? (r.thumbnail.startsWith('http') ? r.thumbnail : pb.files.getURL(r, r.thumbnail)) : (rawImages[0] || '');

          return parseSystemProductRecord({
            id: r.code || r.id || `EGY-ORDER-PRD-${String(idx + 1).padStart(6, '0')}`,
            title: r.title || r.name || 'منتج',
            subtitle: r.subtitle || r.nameEn || '',
            description: r.description || '',
            short_description: r.short_description || r.shortDescription || '',
            handle: r.handle || r.slug || r.id,
            status: r.status || 'published',
            thumbnail,
            images: rawImages,
            category_ids: Array.isArray(r.category_ids) ? r.category_ids : (Array.isArray(r.categoryIds) ? r.categoryIds : []),
            discountable: r.discountable !== false,
            tags: Array.isArray(r.tags) ? r.tags : [],
            options: Array.isArray(r.options) ? r.options : [],
            variants: variantsList,
            price: Number(r.price || 0),
            compare_at_price: r.compare_at_price || r.compareAtPrice ? Number(r.compare_at_price || r.compareAtPrice) : undefined,
            cost_price: Number(r.cost_price || r.costPrice || 0),
            stock: Number(r.stock || 0),
            sku: r.sku || '',
            benefits: Array.isArray(r.benefits) ? r.benefits : [],
            why_product: Array.isArray(r.why_product || r.whyProduct) ? (r.why_product || r.whyProduct) : [],
            faqs: Array.isArray(r.faqs) ? r.faqs : [],
            shipping_policy: r.shipping_policy || r.shippingPolicy || '',
            return_policy: r.return_policy || r.returnPolicy || '',
          });
        })
      );
      cachedSystemProducts = parsedProducts;
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(parsedProducts));
        } catch (e) {}
      }
      return parsedProducts;
    }
  } catch (err) {
    console.warn('PocketBase website products fetch warning:', err);
  }

  const raw = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY_PRODUCTS) : null;
  if (raw) {
    try {
      const parsed: SystemProduct[] = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.some((p: any) => p.id && String(p.id).startsWith('prod-'))) {
        cachedSystemProducts = parsed;
        return parsed;
      }
    } catch (err) { }
  }
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(DEFAULT_SYSTEM_PRODUCTS));
    } catch (e) {}
  }
  cachedSystemProducts = DEFAULT_SYSTEM_PRODUCTS;
  return DEFAULT_SYSTEM_PRODUCTS;
}

let memoizedMappedProducts: WebsiteProduct[] | null = null;

export async function fetchWebsiteProducts(): Promise<WebsiteProduct[]> {
  let productsList: SystemProduct[] = [];

  try {
    productsList = await fetchProductsFromVps();
  } catch (e) {
    const raw = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY_PRODUCTS) : null;
    if (raw) {
      try {
        productsList = JSON.parse(raw);
      } catch (err) {
        productsList = [];
      }
    }
  }

  if (productsList.length === 0 && cachedSystemProducts.length > 0) {
    productsList = cachedSystemProducts;
  }

  const publishedOnly = productsList.filter((p) => p && (p.status === 'published' || p.status === 'active'));
  memoizedMappedProducts = publishedOnly.map(mapSystemProductToWebsiteProduct);
  return memoizedMappedProducts;
}

export function getSystemProductRaw(id: string): SystemProduct | undefined {
  if (cachedSystemProducts.length > 0) {
    const found = cachedSystemProducts.find((p) => p.id === id || p.handle === id);
    if (found) return found;
  }

  const raw = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY_PRODUCTS) : null;
  if (raw) {
    try {
      const parsed: SystemProduct[] = JSON.parse(raw);
      return parsed.find((p) => p.id === id || p.handle === id);
    } catch (e) {
      return undefined;
    }
  }
  return undefined;
}

if (typeof window !== 'undefined') {
  try {
    const rawProd = localStorage.getItem(STORAGE_KEY_PRODUCTS);
    const rawCat = localStorage.getItem('clothing_brand_categories_v4');
    let isProdValid = false;
    if (rawProd) {
      try {
        const parsed = JSON.parse(rawProd);
        isProdValid = Array.isArray(parsed) && parsed.some((p: any) => p.id && String(p.id).startsWith('prod-'));
      } catch (e) {}
    }
    if (!isProdValid) {
      localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(DEFAULT_SYSTEM_PRODUCTS));
      localStorage.setItem('clothing_brand_categories_v4', JSON.stringify([
        {
          id: 'cat-drift',
          name: 'سيارات دريفت وسباقات',
          nameEn: 'Drift & Racing RC Cars',
          slug: 'drift-racing',
          productsCount: 3,
          description: 'سيارات لاسلكية عالية السرعة مصممة للدريفت الاحترافي والسباقات على الطرق الممهدة',
          image: '/images/574577017_122175993854461388_4896917555204571284_n.jpg',
          isActive: true,
        },
        {
          id: 'cat-offroad',
          name: 'سيارات الطرق الوعرة والراليات',
          nameEn: 'Off-Road & Rally 4x4',
          slug: 'offroad-rally',
          productsCount: 3,
          description: 'سيارات دفع رباعي ومساعدات هيدروليك لتخطي الرمال والمناطق الصخرية والوعرة',
          image: '/images/522387787_17963236529952595_1550043071966160496_n.jpg',
          isActive: true,
        },
        {
          id: 'cat-monster',
          name: 'شاحنات مانستر ووحوش السحاب',
          nameEn: 'Monster Trucks & Big Wheels',
          slug: 'monster-trucks',
          productsCount: 3,
          description: 'شاحنات مانستر عملاقة بإطارات ضخمة وقوة استثنائية للقفز والمغامرات',
          image: '/images/516232143_17961184094952595_7183067297816738076_n.jpg',
          isActive: true,
        },
      ]));
    }
  } catch (e) {}

  fetchWebsiteProducts().catch((err) => {
    console.warn('Background website products fetch error:', err);
  });
}

const DEFAULT_SYSTEM_PRODUCTS: SystemProduct[] = [
  {
    id: 'prod-drift-1',
    title: 'Supra Apex Drift RC 1/16',
    handle: 'supra-apex-drift-rc',
    price: 1450,
    compareAtPrice: 1800,
    costPrice: 950,
    stock: 25,
    sku: 'RC-DRIFT-001',
    status: 'published',
    categoryIds: ['cat-drift'],
    thumbnail: '/images/574577017_122175993854461388_4896917555204571284_n.jpg',
    images: ['/images/574577017_122175993854461388_4896917555204571284_n.jpg', '/images/574577462_122175993824461388_8686605834491528472_n.jpg'],
    description: 'سيارة دريفت سريعة 4WD مزودة بمحرك قوي وبطارية قابلة للشحن وإطارات بديلة للدريفت.',
    options: [],
    variants: [{ id: 'var-drift-1', productId: 'prod-drift-1', title: 'افتراضي', sku: 'RC-DRIFT-001', options: {}, price: 1450, compareAtPrice: 1800, costPrice: 950, inventoryQuantity: 25 }],
  },
  {
    id: 'prod-drift-2',
    title: 'GT Speed Demon Drift 4WD',
    handle: 'gt-speed-demon-drift',
    price: 1890,
    compareAtPrice: 2300,
    costPrice: 1200,
    stock: 18,
    sku: 'RC-DRIFT-002',
    status: 'published',
    categoryIds: ['cat-drift'],
    thumbnail: '/images/574577462_122175993824461388_8686605834491528472_n.jpg',
    images: ['/images/574577462_122175993824461388_8686605834491528472_n.jpg', '/images/527879113_17964801899952595_5964286608704454038_n.jpg'],
    description: 'سيارة سباق لاسلكية فائقة السرعة مع إضاءة LED رياضية وريموت كونترول 2.4GHz.',
    options: [],
    variants: [{ id: 'var-drift-2', productId: 'prod-drift-2', title: 'افتراضي', sku: 'RC-DRIFT-002', options: {}, price: 1890, compareAtPrice: 2300, costPrice: 1200, inventoryQuantity: 18 }],
  },
  {
    id: 'prod-drift-3',
    title: 'Nismo Pro Drift Turbo',
    handle: 'nismo-pro-drift-turbo',
    price: 2250,
    compareAtPrice: 2700,
    costPrice: 1500,
    stock: 12,
    sku: 'RC-DRIFT-003',
    status: 'published',
    categoryIds: ['cat-drift'],
    thumbnail: '/images/527879113_17964801899952595_5964286608704454038_n.jpg',
    images: ['/images/527879113_17964801899952595_5964286608704454038_n.jpg', '/images/574577017_122175993854461388_4896917555204571284_n.jpg'],
    description: 'نسخة احترافية من سيارات الدريفت مع نظام تحكم بالسرعة المتغير وهيكل مقاوم للصدمات.',
    options: [],
    variants: [{ id: 'var-drift-3', productId: 'prod-drift-3', title: 'افتراضي', sku: 'RC-DRIFT-003', options: {}, price: 2250, compareAtPrice: 2700, costPrice: 1500, inventoryQuantity: 12 }],
  },
  {
    id: 'prod-offroad-1',
    title: 'Rock Crawler 4x4 Beast',
    handle: 'rock-crawler-4x4-beast',
    price: 2650,
    compareAtPrice: 3200,
    costPrice: 1800,
    stock: 20,
    sku: 'RC-OFF-001',
    status: 'published',
    categoryIds: ['cat-offroad'],
    thumbnail: '/images/522387787_17963236529952595_1550043071966160496_n.jpg',
    images: ['/images/522387787_17963236529952595_1550043071966160496_n.jpg', '/images/520463185_17962437248952595_8312504322118179750_n.jpg'],
    description: 'سيارة تسلق صخور ودفع رباعي حقيقي مع مساعدات هيدروليكية مستقلة لكل إطار.',
    options: [],
    variants: [{ id: 'var-offroad-1', productId: 'prod-offroad-1', title: 'افتراضي', sku: 'RC-OFF-001', options: {}, price: 2650, compareAtPrice: 3200, costPrice: 1800, inventoryQuantity: 20 }],
  },
  {
    id: 'prod-offroad-2',
    title: 'Desert Storm Rally Pro',
    handle: 'desert-storm-rally-pro',
    price: 1980,
    compareAtPrice: 2400,
    costPrice: 1300,
    stock: 15,
    sku: 'RC-OFF-002',
    status: 'published',
    categoryIds: ['cat-offroad'],
    thumbnail: '/images/520463185_17962437248952595_8312504322118179750_n.jpg',
    images: ['/images/520463185_17962437248952595_8312504322118179750_n.jpg', '/images/515165763_17961184145952595_8500447883130795786_n.jpg'],
    description: 'سيارة رالي الصحراء والسفاري المقاومة للماء والأتربة بسرعات تصل إلى 45 كم/ساعة.',
    options: [],
    discountable: true,
    variants: [{ id: 'var-offroad-2', productId: 'prod-offroad-2', title: 'افتراضي', sku: 'RC-OFF-002', options: {}, price: 1980, compareAtPrice: 2400, costPrice: 1300, inventoryQuantity: 15 }],
  },
  {
    id: 'prod-offroad-3',
    title: 'Wild Mud Buggy Extreme',
    handle: 'wild-mud-buggy-extreme',
    price: 2100,
    compareAtPrice: 2600,
    costPrice: 1400,
    stock: 14,
    sku: 'RC-OFF-003',
    status: 'published',
    categoryIds: ['cat-offroad'],
    thumbnail: '/images/515165763_17961184145952595_8500447883130795786_n.jpg',
    images: ['/images/515165763_17961184145952595_8500447883130795786_n.jpg', '/images/522387787_17963236529952595_1550043071966160496_n.jpg'],
    description: 'باجي الطين والمغامرات الصعبة مزودة بتناغم ممتاز بين القوة والمرونة.',
    options: [],
    variants: [{ id: 'var-offroad-3', productId: 'prod-offroad-3', title: 'افتراضي', sku: 'RC-OFF-003', options: {}, price: 2100, compareAtPrice: 2600, costPrice: 1400, inventoryQuantity: 14 }],
  },
  {
    id: 'prod-monster-1',
    title: 'BigBoyz Monster Titan 1/10',
    handle: 'bigboyz-monster-titan',
    price: 3450,
    compareAtPrice: 4200,
    costPrice: 2400,
    stock: 10,
    sku: 'RC-MON-001',
    status: 'published',
    categoryIds: ['cat-monster'],
    thumbnail: '/images/516232143_17961184094952595_7183067297816738076_n.jpg',
    images: ['/images/516232143_17961184094952595_7183067297816738076_n.jpg', '/images/491507343_17952670562952595_6303001782808274531_n.jpg'],
    description: 'شاحنة المانستر الأيقونية BigBoyz بمقاس 1/10 وعجلات مطاطية ضخمة ضد الانزلاق.',
    options: [],
    variants: [{ id: 'var-monster-1', productId: 'prod-monster-1', title: 'افتراضي', sku: 'RC-MON-001', options: {}, price: 3450, compareAtPrice: 4200, costPrice: 2400, inventoryQuantity: 10 }],
  },
  {
    id: 'prod-monster-2',
    title: 'Grave Digger RC Monster',
    handle: 'grave-digger-rc-monster',
    price: 3100,
    compareAtPrice: 3800,
    costPrice: 2100,
    stock: 16,
    sku: 'RC-MON-002',
    status: 'published',
    categoryIds: ['cat-monster'],
    thumbnail: '/images/491507343_17952670562952595_6303001782808274531_n.jpg',
    images: ['/images/491507343_17952670562952595_6303001782808274531_n.jpg', '/images/491441136_17952670526952595_7233438508814282228_n.jpg'],
    description: 'شاحنة الوحش الكلاسيكية مع حركات استعراضية وتخطي الموانع بكل قوة.',
    options: [],
    variants: [{ id: 'var-monster-2', productId: 'prod-monster-2', title: 'افتراضي', sku: 'RC-MON-002', options: {}, price: 3100, compareAtPrice: 3800, costPrice: 2100, inventoryQuantity: 16 }],
  },
  {
    id: 'prod-monster-3',
    title: 'Thunder Beast 4WD Truck',
    handle: 'thunder-beast-4wd-truck',
    price: 2890,
    compareAtPrice: 3500,
    costPrice: 1950,
    stock: 22,
    sku: 'RC-MON-003',
    status: 'published',
    categoryIds: ['cat-monster'],
    thumbnail: '/images/491441136_17952670526952595_7233438508814282228_n.jpg',
    images: ['/images/491441136_17952670526952595_7233438508814282228_n.jpg', '/images/489415892_17951294966952595_4830051359173161620_n.jpg'],
    description: 'شاحنة الرعد ذات السحب القوي والدفع الرباعي المستمر مع عزم دوران مرتفع.',
    options: [],
    variants: [{ id: 'var-monster-3', productId: 'prod-monster-3', title: 'افتراضي', sku: 'RC-MON-003', options: {}, price: 2890, compareAtPrice: 3500, costPrice: 1950, inventoryQuantity: 22 }],
  },
];

export function getLiveWebsiteProducts(): WebsiteProduct[] {
  let productsList: SystemProduct[] = [];

  if (cachedSystemProducts.length > 0 && cachedSystemProducts.some((p: any) => p.id && String(p.id).startsWith('prod-'))) {
    productsList = cachedSystemProducts;
  } else {
    const raw = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY_PRODUCTS) : null;
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.some((p: any) => p.id && String(p.id).startsWith('prod-'))) {
          productsList = parsed;
          cachedSystemProducts = parsed;
        }
      } catch (e) {
        productsList = [];
      }
    }
  }

  if (productsList.length === 0) {
    productsList = DEFAULT_SYSTEM_PRODUCTS;
    cachedSystemProducts = DEFAULT_SYSTEM_PRODUCTS;
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY_PRODUCTS, JSON.stringify(DEFAULT_SYSTEM_PRODUCTS));
      } catch (e) {}
    }
  }

  const publishedOnly = productsList.filter((p) => p && (p.status === 'published' || p.status === 'active'));
  memoizedMappedProducts = publishedOnly.map(mapSystemProductToWebsiteProduct);
  return memoizedMappedProducts;
}

export function getLiveWebsiteProductById(id: string): WebsiteProduct | undefined {
  if (!id) return undefined;
  const all = getLiveWebsiteProducts();
  return all.find((p) => p.id === id || p.sku === id || (p as any).handle === id || (p as any).slug === id);
}
