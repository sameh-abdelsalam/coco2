import { notify } from '@/lib/notify';

export interface CsvColumn<T> {
  header: string;
  value: (row: T) => string | number;
}

const escapeCell = (v: string | number) => {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Downloads rows as a UTF-8 CSV (with BOM so Arabic opens correctly in Excel). */
export function exportToCsv<T>(rows: T[], columns: CsvColumn<T>[], filename: string) {
  const lines = [
    columns.map((c) => escapeCell(c.header)).join(','),
    ...rows.map((r) => columns.map((c) => escapeCell(c.value(r))).join(',')),
  ];
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  notify.success(`تم تصدير ${rows.length} صف`, { description: a.download });
  URL.revokeObjectURL(url);
}
