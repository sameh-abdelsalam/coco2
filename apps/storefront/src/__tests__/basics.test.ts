import { describe, expect, it } from 'vitest';
import { formatEGP } from '../coco/money';
import { countProducts } from '../utils/count-products';
import { latinDigits } from '../utils/latin-digits';
import { showOrderDate } from '../utils/order-date';
import { searchText } from '../utils/search-text';
import { deliveryDetailErrors, normalizeEgyptianPhone, normalizeOrderNumber, validateEgyptianPhone } from '../utils/validation';
import { safeHttpUrl, safePayUrl } from '../utils/safe-url';

describe('store money', () => {
  it('formats pounds with a comma and at most two decimals', () => {
    expect(formatEGP(1450)).toBe('1,450 ج.م');
    expect(formatEGP(99.999)).toBe('100 ج.م');
    expect(formatEGP(12.5)).toBe('12.5 ج.م');
  });
});

describe('order date', () => {
  it('is day first, in 12 hours', () => {
    expect(['2026/12/25 14:26', '2026/12/25 00:05', '2026/12/25 12:00', '2026/12/25'].map(showOrderDate)).toEqual([
      '25/12/2026 2:26 PM',
      '25/12/2026 12:05 AM',
      '25/12/2026 12:00 PM',
      '25/12/2026',
    ]);
  });
});

describe('counted words', () => {
  it('says each count the Arabic way', () => {
    expect([0, 1, 2, 5, 11, 100, 103].map(countProducts)).toEqual(['لا توجد منتجات', 'منتج واحد', 'منتجان', '5 منتجات', '11 منتجًا', '100 منتج', '103 منتجات']);
  });
});

describe('what the customer types', () => {
  it('turns Arabic and Persian digits into English ones', () => {
    expect(latinDigits('٠١٠١٢٣٤٥٦٧٨')).toBe('01012345678');
    expect(latinDigits('۰۱۵۹')).toBe('0159');
    expect(latinDigits('abc 12')).toBe('abc 12');
  });
  it('accepts only Egyptian mobiles, the same rule as the server', () => {
    for (const ok of ['01012345678', '011 1234 5678', '012-1234-5678', '٠١٥١٢٣٤٥٦٧٨', '+201012345678', '+20 101 234 5678', '00201012345678', '1012345678'])
      expect(validateEgyptianPhone(ok).isValid).toBe(true);
    for (const bad of ['', '01312345678', '0101234567', '010123456789', '+201312345678', '20101234567']) expect(validateEgyptianPhone(bad).isValid).toBe(false);
  });
  it('turns every typed shape into the stored 01 form the server accepts', () => {
    for (const typed of ['01012345678', '+201012345678', '0020 101 234 5678', '1012345678', '٠١٠١٢٣٤٥٦٧٨']) expect(normalizeEgyptianPhone(typed)).toBe('01012345678');
  });
});

describe('delivery details a courier can use', () => {
  it('refuses a one-word name and a one-letter address', () => {
    expect(deliveryDetailErrors('أحمد', 'ا')).toEqual({
      name: 'اكتب الاسم بالكامل (الاسم الأول واسم العائلة).',
      address: 'اكتب العنوان بالتفصيل: المنطقة والشارع ورقم المبنى.',
    });
    expect(deliveryDetailErrors('', '')).not.toEqual({});
  });
  it('accepts a full name and a real address', () => {
    expect(deliveryDetailErrors('أحمد محمد', 'مدينة نصر - شارع الطيران - عمارة 15')).toEqual({});
  });
});

describe('Arabic search text', () => {
  it('folds the shapes a customer types into the shapes a merchant saved', () => {
    expect(searchText('حذاءً رياضي')).toBe(searchText('حذاء رياضي'));
    expect(searchText('مدرسه')).toBe(searchText('مدرسة'));
    expect(searchText('إكسسوار')).toBe(searchText('اكسسوار'));
    expect(searchText('مقاس ٤٢')).toBe('مقاس 42');
  });
});

describe('merchant-supplied links', () => {
  it('renders only plain web addresses', () => {
    expect(safeHttpUrl('https://instagram.com/shop')).toBe('https://instagram.com/shop');
    expect(safeHttpUrl('javascript:alert(1)')).toBe('');
    expect(safeHttpUrl('data:text/html;base64,x')).toBe('');
    expect(safePayUrl('/pay/abc')).toBe('/pay/abc');
    expect(safePayUrl('//evil.example/pay')).toBe('');
    expect(safePayUrl('javascript:alert(1)')).toBe('');
  });
});

describe('order number as copied by the customer', () => {
  it('accepts the shapes people paste from WhatsApp', () => {
    for (const typed of ['OR-10401', '10401', '#OR-10401', 'or 10401', 'OR10401', '١٠٤٠١']) expect(normalizeOrderNumber(typed)).toBe('OR-10401');
  });
});

describe('price labels', () => {
  it('never shows a zero-percent saving', async () => {
    const { priceLabels } = await import('../services/productService');
    expect(priceLabels(99900, 100000).discount).toBeUndefined();
    expect(priceLabels(50000, 100000).discount).toBe('50%');
  });
});

describe('the early read of index.html', () => {
  it('asks for the first products exactly as the app does, or they are read twice', async () => {
    const { default: html } = await import('../../index.html?raw');
    const { CATEGORIES_READ, PRODUCTS_READ } = await import('../coco/store-data');
    expect(html).toContain(`'${CATEGORIES_READ}', '${PRODUCTS_READ}'`);
  });
});
