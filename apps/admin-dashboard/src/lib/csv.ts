/**
 * Reading CSV files the merchant uploads (Excel and Google Sheets save CSV). Handles the UTF-8 BOM,
 * quoted cells with commas and line breaks, and the comma, semicolon or tab separator Excel uses
 * by region. Arabic-Indic digits are turned into English ones (CLAUDE.md: digits are always English).
 */

const ARABIC_DIGITS = /[٠-٩]/g;

/** English digits for any Arabic-Indic ones. */
export const latinDigits = (s: string) => s.replace(ARABIC_DIGITS, (d) => String(d.charCodeAt(0) - 0x0660));

/** The separator used in the first line: the one that appears most outside quotes. */
function separatorOf(text: string): string {
  const first = text.split(/\r?\n/, 1)[0] ?? '';
  const count = (c: string) => first.split(c).length - 1;
  return [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0];
}

/** Parses CSV text into rows of trimmed cells; empty lines are dropped. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const sep = separatorOf(src);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  row.push(cell);
  rows.push(row);
  return rows.map((r) => r.map((c) => latinDigits(c.trim()))).filter((r) => r.some((c) => c !== ''));
}

/** Rows as objects keyed by the header line; headers are matched after trimming. */
export function csvRecords(text: string): { headers: string[]; records: Record<string, string>[] } {
  const [head = [], ...body] = parseCsv(text);
  const headers = head.map((h) => h.trim());
  return { headers, records: body.map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? '']))) };
}

/** A number typed in a cell (commas as thousands, "ج.م" after it); NaN when it is not one. */
export const cellNumber = (v: string | undefined) => {
  const s = (v ?? '').replace(/ج\.?م|EGP|جنيه/gi, '').replace(/[,\s]/g, '');
  return s === '' ? NaN : Number(s);
};

/** Downloads a CSV file with the headers and example rows (for an import template). */
export function downloadCsvTemplate(filename: string, headers: string[], rows: string[][]) {
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const text = [headers, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
