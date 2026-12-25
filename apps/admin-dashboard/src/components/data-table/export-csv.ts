import { countWords } from '@/lib/count-words';
import { notify } from '@/lib/notify';
import writeXlsxFile from 'write-excel-file/browser';
import { chooseExportColumns } from '@/components/common/ExportColumnsPrompt';

export interface CsvColumn<T> {
  header: string;
  value: (row: T) => string | number;
}

export const escapeCell = (v: string | number) => {
  // Text a customer typed (a name, an address) must never run as a formula when the CSV opens in Excel.
  const s = typeof v === 'string' && /^[ \t\r\n]*[=+\-@]/.test(v) ? `'${v}` : String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Downloads rows as Excel (xlsx) or a UTF-8 CSV (with BOM so Arabic opens correctly in Excel). */
export async function exportToCsv<T>(rows: T[], allColumns: CsvColumn<T>[], filename: string) {
  // The merchant picks, orders and renames the columns first (flexible import plan, phase 5).
  const choice = await chooseExportColumns(
    filename,
    allColumns.map((c) => c.header),
  );
  if (!choice) return;
  const base = filename.replace(/\.csv$/i, '');
  let blob: Blob;
  // Callers start the export without awaiting it, so a failure is reported here, never silently lost.
  try {
    const columns = choice.columns.flatMap((k) => {
      const column = allColumns[k.index] ?? allColumns.find((c) => c.header === k.header);
      return column ? [{ header: k.name || k.header, value: column.value }] : [];
    });
    if (choice.format === 'xlsx') {
      // Numbers stay numbers in Excel; everything else is text.
      const cell = (v: string | number) => (typeof v === 'number' ? { value: v } : { value: String(v ?? '') });
      blob = await writeXlsxFile([columns.map((c) => ({ value: c.header })), ...rows.map((r) => columns.map((c) => cell(c.value(r))))]).toBlob();
    } else {
      const lines = [columns.map((c) => escapeCell(c.header)).join(','), ...rows.map((r) => columns.map((c) => escapeCell(c.value(r))).join(','))];
      blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    }
  } catch {
    notify.error('تعذّر التصدير', { description: 'حاول مرة أخرى.' });
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${base}.${choice.format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  notify.success(`تم تصدير ${countWords(rows.length, 'row', true)}`, { description: a.download });
  // Revoking in the same moment as the click can cancel the download in some browsers.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
