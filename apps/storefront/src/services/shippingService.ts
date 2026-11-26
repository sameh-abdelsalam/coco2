export interface GovernorateOption {
  governorateName: string;
  carrierName: string;
  carrierId: string;
  price: number;
}

const STORAGE_KEY_SHIPPING = 'clothing_shipping_companies_v4';

export function normalizeGovernorateName(name: string): string {
  if (!name) return '';
  let clean = name.trim().toLowerCase();
  clean = clean.replace(/[أإآ]/g, 'ا');
  if (clean.endsWith('ه')) {
    clean = clean.slice(0, -1) + 'ة';
  }
  return clean.replace(/\s+/g, ' ');
}

// ذاكرة مؤقتة لشركات الشحن من الباك إند
let cachedCompaniesFromApi: any[] | null = null;

export async function fetchShippingCompaniesFromApi(): Promise<any[]> {
  try {
    const res = await fetch('/api/collections/shipping_companies/records');
    if (!res.ok) throw new Error('API fetch failed');
    const data = await res.json();
    if (data && Array.isArray(data.items) && data.items.length > 0) {
      cachedCompaniesFromApi = data.items;
      localStorage.setItem(STORAGE_KEY_SHIPPING, JSON.stringify(data.items));
      return data.items;
    }
  } catch (e) {
    console.warn('Could not fetch shipping companies from API, using local storage cache');
  }
  return getLocalCompanies();
}

function getLocalCompanies(): any[] {
  if (cachedCompaniesFromApi && cachedCompaniesFromApi.length > 0) {
    return cachedCompaniesFromApi;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SHIPPING);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (e) {
    console.error('Error reading shipping companies from storage:', e);
  }
  return [];
}

function parseShippingPrice(val: any, defaultPrice = 50): number {
  if (val === undefined || val === null || val === '') return defaultPrice;
  const num = Number(val);
  return isNaN(num) ? defaultPrice : num;
}

/**
 * الحصول على المحافظات الفعالة الحتمية لشركات الشحن في السيستم
 */
export function getActiveGovernoratesFromSystem(): GovernorateOption[] {
  const companies = getLocalCompanies();
  const activeCompanies = companies.filter((c: any) => c.isActive !== false);
  const optionsMap = new Map<string, GovernorateOption>();

  activeCompanies.forEach((comp: any) => {
    if (comp.governorates && Array.isArray(comp.governorates)) {
      comp.governorates.forEach((g: any) => {
        if (g.isActive !== false) {
          const normKey = normalizeGovernorateName(g.governorateName);
          if (!optionsMap.has(normKey)) {
            optionsMap.set(normKey, {
              governorateName: g.governorateName,
              carrierName: comp.name,
              carrierId: comp.id,
              price: parseShippingPrice(g.baseShippingPrice, 50),
            });
          }
        }
      });
    }
  });

  return Array.from(optionsMap.values());
}

/**
 * حساب سعر وتحديد شركة الشحن حتمياً لمحافظة معينة
 */
export function getShippingRateForGovernorate(governorateName: string): { price: number; carrierName: string; carrierId: string } {
  if (!governorateName) {
    return { price: 50, carrierName: 'غير محدد', carrierId: '' };
  }

  const companies = getLocalCompanies();
  const activeCompanies = companies.filter((c: any) => c.isActive !== false);
  const targetNorm = normalizeGovernorateName(governorateName);

  for (const comp of activeCompanies) {
    if (comp.governorates && Array.isArray(comp.governorates)) {
      for (const g of comp.governorates) {
        if (g.isActive !== false && normalizeGovernorateName(g.governorateName) === targetNorm) {
          return {
            price: parseShippingPrice(g.baseShippingPrice, 50),
            carrierName: comp.name,
            carrierId: comp.id,
          };
        }
      }
    }
  }

  // إذا لم يعثر على المحافظة في الشركات النشطة
  return {
    price: 50,
    carrierName: 'شركة شحن عامة',
    carrierId: 'ship_general',
  };
}
