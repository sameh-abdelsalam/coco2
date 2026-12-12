import { latinDigits } from './latin-digits';

/**
 * Arabic search text as customers type it: hamza forms, ة/ه, ي/ى, diacritics, tatweel and
 * Arabic-Indic digits all fold to one form, so «حذاء» finds «حذاءً» and «مدرسه» finds «مدرسة».
 */
export const searchText = (v: string) =>
  latinDigits(v || '')
    .toLowerCase()
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/\u0640/g, '')
    .replace(/[إأآا]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .trim();
