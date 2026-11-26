export interface WebsiteCategory {
  id: string;
  name: string;
  tag: string;
  itemsCount: string;
  image: string;
  description: string;
  slug: string;
  isActive: boolean;
}

const STORAGE_KEY_CATEGORIES = 'clothing_brand_categories_v4';

let cachedCategories: any[] = [];

export async function fetchCategoriesFromVps(): Promise<any[]> {
  return cachedCategories;
}


const DEFAULT_CATEGORIES: any[] = [];

let memoizedMappedCategories: WebsiteCategory[] | null = null;
let lastRawCategoriesString: string | null = null;

/**
 * الحصول على قائمة التصنيفات والفئات الحية المربوطة بالسيستم فقط (المنشورة والمفعلة)
 */
export function getLiveWebsiteCategories(): WebsiteCategory[] {
  let raw: string | null = null;
  try {
    raw = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY_CATEGORIES) : null;
  } catch (e) {}

  if (raw && raw === lastRawCategoriesString && memoizedMappedCategories) {
    return memoizedMappedCategories;
  }

  let categoriesList: any[] = [];
  if (cachedCategories.length > 0 && Array.isArray(cachedCategories)) {
    categoriesList = cachedCategories.filter((c: any) => c && c.isActive !== false);
  } else if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        categoriesList = parsed.filter((c: any) => c && c.isActive !== false);
      }
    } catch (e) {}
  }

  if (categoriesList.length === 0) {
    categoriesList = DEFAULT_CATEGORIES;
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY_CATEGORIES, JSON.stringify(DEFAULT_CATEGORIES));
      } catch (e) {}
    }
  }

  const RC_FALLBACK_IMAGES = [
    '/images/574577017_122175993854461388_4896917555204571284_n.jpg',
    '/images/522387787_17963236529952595_1550043071966160496_n.jpg',
    '/images/516232143_17961184094952595_7183067297816738076_n.jpg',
    '/images/574577462_122175993824461388_8686605834491528472_n.jpg',
    '/images/520463185_17962437248952595_8312504322118179750_n.jpg',
    '/images/515165763_17961184145952595_8500447883130795786_n.jpg',
  ];
  memoizedMappedCategories = categoriesList.map((cat: any, idx: number) => {
    const defaultImg = RC_FALLBACK_IMAGES[idx % RC_FALLBACK_IMAGES.length];
    return {
      id: String(cat.id),
      name: String(cat.name || 'فئة بدون عنوان'),
      tag: String(cat.nameEn || cat.name || 'فئة'),
      itemsCount: `${cat.productsCount || 0} قطعة متوفرة`,
      image: cat.image || defaultImg,
      description: String(cat.description || `تشكيلة ${cat.name || 'المنتجات'} العصرية المربوطة بالسيستم`),
      slug: String(cat.slug || cat.id),
      isActive: cat.isActive !== undefined ? Boolean(cat.isActive) : true,
    };
  });

  lastRawCategoriesString = raw;
  return memoizedMappedCategories;
}

export function getWebsiteCategoryById(id: string): WebsiteCategory | undefined {
  const all = getLiveWebsiteCategories();
  return all.find((c) => c.id === id || (c.slug && c.slug.toLowerCase() === id.toLowerCase()));
}
