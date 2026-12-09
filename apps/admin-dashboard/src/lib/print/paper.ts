/**
 * Paper sizes for shipping papers (owner, 2026-11-28). The merchant picks one per
 * device, since the printer belongs to the device; the choice is remembered on that device.
 */

export type WaybillPaper = 'thermal_4x6' | 'thermal_100' | 'a6' | 'a5' | 'a4_4up' | 'roll_80';
export type SheetPaper = 'a4' | 'a4_landscape' | 'roll_80';

export interface PaperDef<T extends string> {
  id: T;
  label: string;
  hint: string;
  /** CSS @page size. */
  page: string;
  /** Width and height of one waybill or the printable sheet, in millimetres (height 0 = as long as needed). */
  width: number;
  height: number;
  /** Waybills per page (A4 holds 4). */
  perPage: number;
}

export const WAYBILL_PAPERS: PaperDef<WaybillPaper>[] = [
  {
    id: 'thermal_4x6',
    label: 'ملصق حراري 4×6 بوصة (100×150 مم)',
    hint: 'المقاس الأشهر لطابعات البوالص الحرارية وشركات الشحن.',
    page: '100mm 150mm',
    width: 100,
    height: 150,
    perPage: 1,
  },
  { id: 'thermal_100', label: 'ملصق حراري 100×100 مم', hint: 'ملصق مربع للطابعات الحرارية.', page: '100mm 100mm', width: 100, height: 100, perPage: 1 },
  { id: 'a6', label: 'ورق A6', hint: 'ربع ورقة A4.', page: 'A6', width: 105, height: 148, perPage: 1 },
  { id: 'a5', label: 'ورق A5', hint: 'نصف ورقة A4، خط أكبر.', page: 'A5', width: 148, height: 210, perPage: 1 },
  { id: 'a4_4up', label: 'ورق A4 (4 بوالص في الصفحة)', hint: 'لأي طابعة مكتبية عادية، تُقص بعد الطباعة.', page: 'A4', width: 105, height: 148.5, perPage: 4 },
  { id: 'roll_80', label: 'رول إيصالات 80 مم', hint: 'لطابعات الكاشير الحرارية.', page: '80mm auto', width: 80, height: 0, perPage: 1 },
];

export const SHEET_PAPERS: PaperDef<SheetPaper>[] = [
  { id: 'a4', label: 'ورق A4 طولي', hint: 'لأي طابعة مكتبية.', page: 'A4 portrait', width: 210, height: 297, perPage: 1 },
  { id: 'a4_landscape', label: 'ورق A4 عرضي', hint: 'أعمدة أعرض للعناوين الطويلة.', page: 'A4 landscape', width: 297, height: 210, perPage: 1 },
  { id: 'roll_80', label: 'رول إيصالات 80 مم', hint: 'كشف مختصر لطابعة الكاشير.', page: '80mm auto', width: 80, height: 0, perPage: 1 },
];

const KEY = 'coco_print_papers';

export interface PrintPrefs {
  waybill: WaybillPaper;
  sheet: SheetPaper;
}

const DEFAULTS: PrintPrefs = { waybill: 'thermal_4x6', sheet: 'a4' };

export function loadPrintPrefs(): PrintPrefs {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<PrintPrefs>;
    return {
      waybill: WAYBILL_PAPERS.some((p) => p.id === saved.waybill) ? saved.waybill! : DEFAULTS.waybill,
      sheet: SHEET_PAPERS.some((p) => p.id === saved.sheet) ? saved.sheet! : DEFAULTS.sheet,
    };
  } catch {
    return DEFAULTS;
  }
}

export function savePrintPrefs(p: PrintPrefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Private mode: the choice lasts for this visit only.
  }
}
