import { decimalText } from '@/lib/csv';
import { GOVERNORATES } from '@/lib/order-catalog';
import { phoneDigits } from '@/lib/phone';

/**
 * Cleaning of the values Egyptian sheets carry in many shapes (flexible import plan, phase 1).
 * Each cleaner returns the clean value, or undefined when it cannot read it (the row then shows
 * its own error, never a guess).
 */

/** Arabic-Indic digits to English ones. */
export const latinDigits = (v: string) => v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));

/** 010 1234 5678, +201012345678, 00201012345678, 1012345678 -> 01012345678. */
export function cleanPhone(v: string): string | undefined {
  let d = phoneDigits(v);
  if (d.startsWith('0020')) d = d.slice(4);
  else if (d.startsWith('20') && d.length === 12) d = d.slice(2);
  if (d.length === 10 && d.startsWith('1')) d = '0' + d;
  return /^01[0125]\d{8}$/.test(d) ? d : undefined;
}

/** "1,250 ج.م", "99,5", "1250ج", "EGP 1250.50", "١٢٥٠" -> 1250 / 99.5 / 1250.5. */
export function cleanMoney(v: string): number | undefined {
  // decimalText decides the comma: "99,5" is 99.5, never 995; "1,250" keeps its thousands.
  const s = decimalText(
    latinDigits(v)
      .replace(/\s/g, '')
      .replace(/(ج\.?م\.?|جنيه|ج|egp|le|l\.e\.?)/gi, ''),
  );
  if (s === '') return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : undefined;
}

/** Arabic letters compared without hamza forms, ta marbuta, alef maqsura, "ال" or spaces. */
export const normArabic = (v: string) =>
  latinDigits(v)
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[ً-ْ]/g, '')
    .replace(/(^|\s)ال/g, '$1')
    .replace(/[\s\-_.]/g, '');

/** Other names merchants and companies write for a governorate. */
const GOV_ALIASES: Record<string, string[]> = {
  القاهرة: ['cairo', 'مصر', 'القاهره الكبرى'],
  الجيزة: ['giza', 'جيزه'],
  الإسكندرية: ['alexandria', 'alex', 'اسكندريه', 'إسكندرية'],
  القليوبية: ['qalyubia', 'qaliubiya', 'قليوبيه'],
  الشرقية: ['sharqia', 'sharkia', 'شرقيه'],
  الدقهلية: ['dakahlia', 'دقهليه'],
  الغربية: ['gharbia', 'غربيه'],
  المنوفية: ['menofia', 'monufia', 'منوفيه'],
  البحيرة: ['beheira', 'behira', 'بحيره'],
  'كفر الشيخ': ['kafr el sheikh', 'kafr elsheikh'],
  دمياط: ['damietta'],
  بورسعيد: ['port said', 'بور سعيد'],
  الإسماعيلية: ['ismailia', 'اسماعيليه'],
  السويس: ['suez'],
  الفيوم: ['fayoum', 'faiyum'],
  'بني سويف': ['beni suef', 'bani sweif'],
  المنيا: ['minya', 'menia'],
  أسيوط: ['assiut', 'asyut'],
  سوهاج: ['sohag'],
  قنا: ['qena'],
  الأقصر: ['luxor'],
  أسوان: ['aswan'],
  'البحر الأحمر': ['red sea', 'الغردقه', 'hurghada'],
  'الوادي الجديد': ['new valley'],
  مطروح: ['matrouh', 'marsa matrouh'],
  'شمال سيناء': ['north sinai'],
  'جنوب سيناء': ['south sinai', 'شرم الشيخ', 'sharm el sheikh'],
};

/** Any spelling of a governorate -> its name in CoCo Orders' list, or undefined. */
export function cleanGovernorate(v: string): string | undefined {
  const want = normArabic(v);
  if (!want) return undefined;
  for (const g of GOVERNORATES) {
    if (normArabic(g.name) === want) return g.name;
  }
  for (const [name, aliases] of Object.entries(GOV_ALIASES)) {
    if (aliases.some((a) => normArabic(a) === want)) {
      return GOVERNORATES.find((g) => normArabic(g.name) === normArabic(name))?.name;
    }
  }
  return undefined;
}

/** "2026-11-29", "29/11/2026", "29-11-2026", Excel serial 46355 -> "2026-11-29"; a day that does not exist is refused. */
export function cleanDate(v: string): string | undefined {
  const s = latinDigits(v).trim();
  const real = (y: number, mo: number, d: number) => {
    const t = new Date(Date.UTC(y, mo - 1, d));
    return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
  };
  const ymd = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (ymd) return real(Number(ymd[1]), Number(ymd[2]), Number(ymd[3])) ? s.slice(0, 10) : undefined;
  const dmy = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/);
  if (dmy) return real(Number(dmy[3]), Number(dmy[2]), Number(dmy[1])) ? `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}` : undefined;
  if (/^\d{5}$/.test(s)) return new Date(Date.UTC(1899, 11, 30) + Number(s) * 86400000).toISOString().slice(0, 10);
  return undefined;
}
