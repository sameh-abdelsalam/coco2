import { normArabic } from './clean';

/** One field an import needs, with the column names merchants and companies use for it. */
export interface SheetField {
  key: string;
  label: string;
  required?: boolean;
  synonyms: string[];
}

/** field key -> the file's column name. */
export type ColumnMapping = Record<string, string>;

/**
 * Matches a file's columns to an import's fields by name (flexible import plan, phase 2): exact
 * normalized names first, then a column that contains a synonym. Each column is used once.
 */
export function autoMap(fields: SheetField[], headers: string[]): ColumnMapping {
  const used = new Set<string>();
  const out: ColumnMapping = {};
  const norm = headers.map((h) => ({ h, n: normArabic(h) }));
  for (const exact of [true, false]) {
    for (const f of fields) {
      if (out[f.key]) continue;
      const names = [f.label, f.key, ...f.synonyms].map(normArabic).filter(Boolean);
      const hit = norm.find(({ h, n }) => !used.has(h) && names.some((s) => (exact ? n === s : n.includes(s) && s.length >= 3)));
      if (hit) {
        out[f.key] = hit.h;
        used.add(hit.h);
      }
    }
  }
  return out;
}

/** The required fields no column was matched to. */
export const missingFields = (fields: SheetField[], mapping: ColumnMapping) => fields.filter((f) => f.required && !mapping[f.key]);

/** Rewrites each record to the import's own column names, so its reader works on any file. */
export function applyMapping(records: Record<string, string>[], fields: SheetField[], mapping: ColumnMapping): Record<string, string>[] {
  return records.map((r) => Object.fromEntries(fields.map((f) => [f.label, mapping[f.key] ? (r[mapping[f.key]] ?? '') : ''])));
}

/** A stable key for a set of headers, to recognize a file shape again (saved templates). */
export const headerFingerprint = (headers: string[]) => headers.map(normArabic).filter(Boolean).sort().join('|');
