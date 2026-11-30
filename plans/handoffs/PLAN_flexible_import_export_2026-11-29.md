# Plan: flexible import and export (any sheet, any company)

> **Status:** Done
> Owner (2026-11-29): every shipping company and every merchant sheet has its own columns; imports
> and exports must adapt without code changes. Agreed design: ready templates recognized by their
> headers first, automatic cleaning of Egyptian data, manual column mapping only as a fallback and
> saved once, Google Sheets by link. Start with company COD statements and order imports.
> Rules: CLAUDE.md, one PR per phase, tests through `bash tools/test-quiet.sh`, no screenshots.

## Phases

1. **Sheet reading + cleaning (dashboard, shared).** `src/lib/sheets/`: read CSV and Excel (xlsx,
   SheetJS) into rows; cleaners for Egyptian data: phone (010/+20/Arabic digits/spaces -> 01xxxxxxxxx
   via `lib/phone.ts`), governorate (names and spellings -> the 27 names of `order-catalog.ts`),
   money ("1,250 ج.م", "1250ج" -> number), Excel dates, Arabic digits. Unit tests.
2. **Column matching.** Each import target (orders, products, customers, company statement) lists
   its fields with Arabic and English synonyms; headers are matched automatically (normalized
   Arabic). `ImportDialog` accepts xlsx, auto-maps, and shows a mapping step only for required
   fields it could not match; the mapping can be saved as a named template.
3. **Templates on the server.** Migration `import_templates` (tenant, target, name, header
   fingerprint, mapping JSON), `GET/POST/DELETE /admin/import-templates`; a file whose headers match
   a saved fingerprint uses it at once, for the whole team.
4. **Company statements through the same engine.** The carrier card's «استيراد كشف التحصيل» reads
   any company's Excel/CSV, maps to tracking/amount/fees/ref, then calls the existing statement API.
   Ready templates for Bosta, Aramex, Mylerz, ShipBlu, Turbo statements ([VERIFY] with real files).
5. **Export templates.** Choose columns, order, header names and format (xlsx/CSV), save as a named
   export template (e.g. a company's upload sheet); used by `exportToCsv` callers.
6. **Google Sheets by link.** A public/shared sheet link is read as CSV
   (`/export?format=csv`), then goes through phases 1-3.

## Progress log

- 2026-11-29: plan written; next: phase 1.
- 2026-11-29: phase 1 done (not committed yet): `src/lib/sheets/read.ts` (CSV + xlsx through
  read-excel-file, Google Sheets link as CSV), `clean.ts` (phone, money, governorate with aliases,
  dates incl. Excel serials, Arabic digits), `match.ts` (autoMap by synonyms, missingFields,
  applyMapping, headerFingerprint); quick checks `sheets.check.ts` pass (`npx tsx`). Next: phase 2,
  ImportDialog reads xlsx, auto-maps, mapping step for unmatched required fields.
- 2026-11-29: phases 2 and 4 in one PR with phase 1. `ImportDialog` (every import) reads CSV,
  xlsx or a Google Sheets link; matches columns by name and `spec.synonyms`; a mapping step asks
  only for required fields it could not match, and the mapping can be saved for the same file
  shape (in the browser for now; the server templates are phase 3). Orders import: synonyms for
  every column, phone/governorate/money cleaned. Company statements: the carrier card reads any
  company's Excel/CSV, finds tracking/amount/fees/ref columns by name (`STATEMENT_FIELDS`),
  cleans amounts and sends the API's statement CSV. Next: phase 3 (server templates), products
  and customers synonyms, phase 5 export templates.
- 2026-11-29: phases 1, 2, 4 merged as #71. Phase 3 in one PR: migration 0040 `import_templates`
  (tenant, target, header fingerprint, mapping; forced RLS), `GET|PUT /admin/import-templates`
  (`internal/importtemplates`), `ImportDialog` loads a saved mapping for the file shape before
  matching and saves the confirmed one on the server (whole team). Next: phase 5 export templates,
  products and customers synonyms.
- 2026-11-29: phase 3 merged as #72. Phase 6 (Google Sheets by link) was done inside phase 2.
  STOPPED HERE (weekly limit near 98%). Left, in order:
  1. Phase 5 export templates: `exportToCsv` (components/data-table/export-csv.ts, 20 callers)
     opens one shared window before downloading: tick/untick columns, move them up/down, rename
     headers, CSV or Excel (needs an xlsx writer, e.g. write-excel-file), "save as template";
     save through `PUT /admin/import-templates` with target `export:<file name>` (reuse the table,
     fingerprint "default"), load it next time. Use the imperative pattern of `choosePaper`.
  2. DONE in #73 for products (synonyms + money cleaning). Customers import, if one is added,
     like `ORDER_IMPORT.synonyms`, and cleaners for their money/phone columns.
  3. Ready statement templates per company ([VERIFY] with real Bosta/Aramex/Mylerz/ShipBlu/Turbo
     files): add their exact column names to `STATEMENT_FIELDS` synonyms.
  4. A mapping step for statements (today a missing column is reported by name only).
- 2026-11-29: phase 5 (export templates) in one PR: `exportToCsv` (all 20 callers) first opens
  `ExportColumnsPrompt` (mounted once in App.tsx, `chooseExportColumns`): keep/drop, order and
  rename columns, save the shape per export (import templates API, target `export:<file>`,
  fingerprint `default`), reused next time. CSV only: an Excel writer is still left. Left: Excel
  export (xlsx writer), ready statement column names per company from real files, a mapping step
  for statements.
- 2026-11-29: phase 5 merged as #74. Excel export in one PR: the export window chooses Excel
  (default) or CSV; `exportToCsv` writes xlsx through write-excel-file (MIT), numbers kept as
  numbers. Left: ready statement column names per company from real files, a mapping step for
  statements. The plan's agreed phases are otherwise done.
- 2026-11-30: statements through the import window (owner: flexible, each merchant sets it himself,
  no fixed company lists). «استيراد كشف التحصيل» opens `ImportDialog` with `statementImportSpec`
  (Excel, CSV or a Google Sheets link), the mapping is saved per company (`statement-<carrier>`),
  the review step has «تعديل ربط الأعمدة», and the statement is sent in one request (`saveAll`).
  The plan is complete.
