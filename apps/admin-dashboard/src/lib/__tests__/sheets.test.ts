import { it } from 'vitest';
import { cleanDate, cleanGovernorate, cleanMoney, cleanPhone } from '@/lib/sheets/clean';
import { autoMap } from '@/lib/sheets/match';

const eq = (a: unknown, b: unknown, what: string) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
};

// The sheet cleaners and column matching of the import (was a hand-run script).
it('sheet cleaners and matching', () => {
  eq(cleanPhone('+20 101 234 5678'), '01012345678', 'phone +20');
  eq(cleanPhone('٠١٠١٢٣٤٥٦٧٨'), '01012345678', 'phone arabic digits');
  eq(cleanPhone('1012345678'), '01012345678', 'phone missing 0');
  eq(cleanPhone('0101234'), undefined, 'phone short');
  eq(cleanMoney('1,250 ج.م'), 1250, 'money');
  eq(cleanMoney('EGP 99.5'), 99.5, 'money egp');
  eq(cleanMoney('99,5'), 99.5, 'money decimal comma');
  eq(cleanMoney('1,250,50'), 1250.5, 'money thousands and decimal comma');
  eq(cleanMoney('abc'), undefined, 'money bad');
  eq(cleanGovernorate('القاهره'), 'القاهرة', 'gov spelling');
  eq(cleanGovernorate('Alex'), 'الإسكندرية', 'gov alias');
  eq(cleanGovernorate('جيزه'), 'الجيزة', 'gov no article');
  eq(cleanDate('29/11/2026'), '2026-11-29', 'date dmy');
  eq(cleanDate('46355'), '2026-11-29', 'date excel');
  eq(cleanDate('2026-13-40'), undefined, 'date impossible');
  eq(cleanDate('31/02/2026'), undefined, 'date february 31');
  const m = autoMap(
    [
      { key: 'tracking', label: 'رقم الشحنة', required: true, synonyms: ['awb', 'tracking number', 'رقم البوليصة', 'barcode'] },
      { key: 'amount', label: 'المبلغ', required: true, synonyms: ['cod', 'cod amount', 'المبلغ المحصل', 'collected'] },
    ],
    ['Barcode', 'Customer', 'COD Amount'],
  );
  eq(m, { tracking: 'Barcode', amount: 'COD Amount' }, 'automap');
});
