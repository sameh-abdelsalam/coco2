/**
 * Reading CSV files the merchant uploads (Excel and Google Sheets save CSV). Handles the UTF-8 BOM,
 * quoted cells with commas and line breaks, and the comma, semicolon or tab separator Excel uses
 * by region. Arabic-Indic digits are turned into English ones (CLAUDE.md: digits are always English).
 */

const ARABIC_DIGITS = /[٠-٩۰-۹]/g;

/** English digits for any Arabic-Indic ones (both ٠-٩ and ۰-۹). */
export const latinDigits = (s: string) => s.replace(ARABIC_DIGITS, (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06f0 ? 0x06f0 : 0x0660)));

/**
 * A decimal as typed or pasted, in one spelling: the Arabic decimal mark ٫ is a point, the
 * thousands mark ٬ is dropped, and a comma is a decimal mark when it is followed by 1-2 digits
 * ("99,5" is 99.5, never 995) and a thousands mark when followed by exactly 3 ("1,250").
 */
export const decimalText = (v: string) => {
  let s = latinDigits(v).replace(/٫/g, '.').replace(/٬/g, '');
  if (s.includes('.')) return s.replace(/,/g, '');
  const parts = s.split(',');
  if (parts.length === 1) return s;
  const last = parts[parts.length - 1];
  const decimal = last.length !== 3 && parts.slice(0, -1).every((p, i) => i === 0 || p.replace(/\D/g, '').length === 3);
  return decimal ? `${parts.slice(0, -1).join('')}.${last}` : parts.join('');
};

/** The separator used in the first line: the one that appears most outside quotes. */
function separatorOf(text: string): string {
  const first = text.split(/\r?\n/, 1)[0] ?? '';
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
  let quoted = false;
  for (let i = 0; i < first.length; i++) {
    const ch = first[i];
    if (ch === '"') {
      if (quoted && first[i + 1] === '"') i++;
      else quoted = !quoted;
    } else if (!quoted && ch in counts) counts[ch]++;
  }
  return [',', ';', '\t'].sort((a, b) => counts[b] - counts[a])[0];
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
    } else if (ch === '"' && cell.trim() === '') {
      cell = '';
      quoted = true;
    }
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
  // A repeated or empty header keeps its own column ("الهاتف (2)") instead of overwriting the first.
  const seen = new Map<string, number>();
  const headers = head.map((h, i) => {
    const name = h.trim() || `عمود ${i + 1}`;
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return n === 1 ? name : `${name} (${n})`;
  });
  return { headers, records: body.map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? '']))) };
}

/** A number typed in a cell ("1,250 ج.م", "99,5", "٩٩٫٥"); NaN when it is not one plain number. */
export const cellNumber = (v: string | undefined) => {
  const s = decimalText((v ?? '').replace(/ج\.?م|EGP|جنيه/gi, '').replace(/[\s−]/g, (c) => (c === '−' ? '-' : '')));
  return /^[+-]?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
};

/** Downloads a CSV file with the headers and example rows (for an import template). */
export function downloadCsvTemplate(filename: string, headers: string[], rows: string[][]) {
  const esc = (v: string) => {
    // An example a merchant typed must never run as a formula when the template opens in Excel.
    const safe = /^[ \t\r\n]*[=+\-@]/.test(v) ? `'${v}` : v;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const text = [headers, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoking in the same moment as the click can cancel the download in some browsers.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
