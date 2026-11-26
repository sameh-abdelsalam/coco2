export interface SystemDiscount {
  id: string;
  code: string;
  title: string;
  type: 'percentage' | 'fixed';
  value: number;
  minSpend: number;
  usedCount: number;
  maxUses: number;
  startDate: string;
  endDate: string;
  status: 'active' | 'expired' | 'scheduled';
}

const STORAGE_KEY_DISCOUNTS = 'clothing_brand_discounts_v4';

const FALLBACK_DISCOUNTS: SystemDiscount[] = [];

export interface CouponValidationResult {
  valid: boolean;
  couponCode: string;
  discountAmount: number;
  message: string;
  discount?: SystemDiscount;
}

/**
 * الحصول على قائمة الخصومات والكوبونات من السيستم
 */
export function getSystemDiscounts(): SystemDiscount[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_DISCOUNTS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch (e) {
    console.error('Error reading discounts from system:', e);
  }
  return FALLBACK_DISCOUNTS;
}

/**
 * التحقق الصارم من صحة كود الخصم المكتوب في الخروج
 */
export function validateCouponCode(inputCode: string, itemsSubtotal: number): CouponValidationResult {
  const cleanCode = inputCode.trim().toUpperCase();
  if (!cleanCode) {
    return {
      valid: false,
      couponCode: '',
      discountAmount: 0,
      message: 'يرجى إدخال كود الخصم',
    };
  }

  const discounts = getSystemDiscounts();
  const matched = discounts.find((d) => d.code.trim().toUpperCase() === cleanCode);

  if (!matched) {
    return {
      valid: false,
      couponCode: cleanCode,
      discountAmount: 0,
      message: 'عذراً، كود الخصم المدخل غير صحيح أو غير موجود في النظام',
    };
  }

  if (matched.status !== 'active') {
    if (matched.status === 'expired') {
      return {
        valid: false,
        couponCode: cleanCode,
        discountAmount: 0,
        message: 'عذراً، انتهت صلاحية هذا الكود',
      };
    }
    if (matched.status === 'scheduled') {
      return {
        valid: false,
        couponCode: cleanCode,
        discountAmount: 0,
        message: 'هذا الكود غير فعال حالياً ومجدول للاستخدام لاحقاً',
      };
    }
  }

  // فحص تاريخ الانتهاء
  if (matched.endDate) {
    const end = new Date(matched.endDate);
    if (new Date() > end) {
      return {
        valid: false,
        couponCode: cleanCode,
        discountAmount: 0,
        message: 'عذراً، كود الخصم منتهي الصلاحية',
      };
    }
  }

  // فحص الحد الأقصى للاستخدام
  if (matched.maxUses > 0 && matched.usedCount >= matched.maxUses) {
    return {
      valid: false,
      couponCode: cleanCode,
      discountAmount: 0,
      message: 'تم تجاوز الحد الأقصى لاستخدام هذا الكود',
    };
  }

  // فحص الحد الأدنى للطلب
  if (itemsSubtotal < matched.minSpend) {
    return {
      valid: false,
      couponCode: cleanCode,
      discountAmount: 0,
      message: `كود الخصم يتطلب حداً أدنى للمشتريات بقيمة ${matched.minSpend.toLocaleString('ar-EG')} ج.م`,
    };
  }

  // حساب قيمة الخصم
  let discountAmount = 0;
  if (matched.type === 'percentage') {
    discountAmount = Math.round((itemsSubtotal * matched.value) / 100);
  } else {
    discountAmount = matched.value;
  }

  // لا تتجاوز قيمة الخصم إجمالي المشتريات
  discountAmount = Math.min(discountAmount, itemsSubtotal);

  return {
    valid: true,
    couponCode: cleanCode,
    discountAmount,
    message: `تم تطبيق كود الخصم "${matched.code}" بنجاح (-${discountAmount.toLocaleString('ar-EG')} ج.م)!`,
    discount: matched,
  };
}

/**
 * زيادة عداد استخدام الكوبون في السيستم عند إنشاء الطلب
 */
export function incrementCouponUsage(couponCode: string): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_DISCOUNTS);
    let discounts: SystemDiscount[] = raw ? JSON.parse(raw) : FALLBACK_DISCOUNTS;
    const cleanCode = couponCode.trim().toUpperCase();

    const idx = discounts.findIndex((d) => d.code.trim().toUpperCase() === cleanCode);
    if (idx !== -1) {
      discounts[idx].usedCount = (discounts[idx].usedCount || 0) + 1;
      localStorage.setItem(STORAGE_KEY_DISCOUNTS, JSON.stringify(discounts));
      window.dispatchEvent(new Event('storage'));
    }
  } catch (e) {
    console.error('Error updating coupon usage count:', e);
  }
}
