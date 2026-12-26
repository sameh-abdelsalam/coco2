import { readSheet } from 'read-excel-file/browser';
import { csvRecords } from '@/lib/csv';

/** A sheet read from a file: its header row and one record per line, every cell as text. */
export interface SheetRows {
  headers: string[];
  records: Record<string, string>[];
}

const cellText = (v: unknown): string => {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).trim();
};

/**
 * Reads a CSV or Excel (xlsx) file into rows (flexible import plan, phase 1). Empty lines are
 * skipped; the first non-empty line is the header.
 */
export async function readSheetFile(file: File): Promise<SheetRows> {
  if (/\.xlsx$/i.test(file.name)) {
    const data = (await readSheet(file)) as unknown[][];
    const rows = data.map((r) => r.map(cellText)).filter((r) => r.some((c) => c !== ''));
    const [head = [], ...body] = rows;
    const headers = head.map((h) => h.trim());
    return { headers, records: body.map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? '']))) };
  }
  if (/\.xls$/i.test(file.name)) throw new Error('صيغة xls القديمة غير مدعومة. احفظ الملف من Excel بصيغة xlsx أو CSV.');
  return csvRecords((await file.text()).replace(/^﻿/, ''));
}

/** Reads a shared Google Sheets link as CSV (the sheet must be shared for anyone with the link). */
export async function readGoogleSheet(link: string): Promise<SheetRows> {
  const m = link.match(/docs\.google\.com\/spreadsheets\/d\/([\w-]+)/);
  if (!m) throw new Error('الرابط ليس رابط Google Sheets.');
  const gid = link.match(/[#&?]gid=(\d+)/)?.[1] ?? '0';
  const res = await fetch(`https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv&gid=${gid}`).catch(() => null);
  // A sheet that is not shared sends the browser to Google's sign-in, which it refuses.
  if (!res?.ok) throw new Error('تعذّر فتح الشيت. اجعل المشاركة «أي شخص لديه الرابط» وتأكد من الاتصال بالإنترنت، ثم حاول مرة أخرى.');
  return csvRecords(await res.text());
}
