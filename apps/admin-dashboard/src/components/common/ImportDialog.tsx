import { countWords, type CountedWord } from '@/lib/count-words';
import { SearchSelect } from './SearchSelect';
import { useEffect, useId, useRef, useState, type ComponentType } from 'react';
import { cn } from 'cn';
import { Download, FileSpreadsheet, FileUp, Link2, X } from 'lucide-react';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { usePresence } from '@/hooks/use-presence';
import { downloadCsvTemplate } from '@/lib/csv';
import { readGoogleSheet, readSheetFile, type SheetRows } from '@/lib/sheets/read';
import { applyMapping, autoMap, headerFingerprint, missingFields, type ColumnMapping, type SheetField } from '@/lib/sheets/match';
import { notify } from '@/lib/notify';
import { api, errorMessage } from '@/lib/api/client';

/** One row read from the file: what will be saved, or why it cannot be. */
export interface ImportRow<T> {
  /** Line number in the file (the header is line 1). */
  line: number;
  label: string;
  value?: T;
  error?: string;
}

type SaveResult = string | undefined | { note: string };

/** A second way to bring the items: read from an address. It hands over the rows to review. */
export interface LinkImportProps<T> {
  onRows: (from: string, rows: ImportRow<T>[]) => void;
}

/** What an import needs: the columns, how to read the file, and how to save one item. */
export interface ImportSpec<T> {
  title: string;
  /** Short explanation above the file picker. */
  hint: string;
  /** Column names of the template, the required ones first. */
  headers: string[];
  /** Example rows for the template file. */
  example: string[][];
  templateName: string;
  /** Reads every record of the file into items (several lines may make one item). */
  read: (records: Record<string, string>[]) => ImportRow<T>[];
  /** Saves one item; returns the error message, undefined, or a note about a saved item that still lacks something. */
  save?: (value: T) => Promise<SaveResult>;
  /**
   * Saves every item in one request instead (a company statement is settled as a whole); returns
   * the error message, or undefined. Takes the place of `save`.
   */
  saveAll?: (values: T[]) => Promise<string | undefined>;
  /** Word for the items in messages, for example "منتج". */
  noun: CountedWord;
  /**
   * Other column names merchants and companies use for each header (flexible import plan): any
   * file whose columns can be matched is read, whatever their order or names.
   */
  synonyms?: Record<string, string[]>;
  /**
   * Downloads CoCo Orders' own Excel file. When given, only that file is accepted: its columns are
   * known, so nothing is matched or asked (products, owner 2026-12-25).
   */
  ownTemplate?: () => Promise<void>;
  /** The items can also come from an address. */
  link?: ComponentType<LinkImportProps<T>>;
  /** Items saved together; one by one unless said. */
  atOnce?: number;
  /** Words of the toolbar button; "استيراد من ملف" unless said. */
  button?: string;
}

/** The fields of an import: its headers (the first two required) with their other names. */
const fieldsOf = (spec: ImportSpec<unknown>): SheetField[] => spec.headers.map((h, i) => ({ key: h, label: h, required: i < 2, synonyms: spec.synonyms?.[h] ?? [] }));

/** The saved column mapping of one file shape, shared by the store's team (import templates API). */
async function loadSaved(target: string, headers: string[]): Promise<ColumnMapping | null> {
  try {
    const res = await api<{ data: { mapping: ColumnMapping } }>(
      'GET',
      `/admin/import-templates?target=${encodeURIComponent(target)}&fingerprint=${encodeURIComponent(headerFingerprint(headers))}`,
    );
    return res.data.mapping;
  } catch {
    return null;
  }
}

const saveMapping = (target: string, headers: string[], mapping: ColumnMapping) =>
  api('PUT', '/admin/import-templates', { target, fingerprint: headerFingerprint(headers), name: target, mapping });

type Phase =
  | { kind: 'map'; file: string; headers: string[]; records: Record<string, string>[]; mapping: ColumnMapping; save: boolean }
  | { kind: 'pick' }
  | { kind: 'review'; rows: ImportRow<unknown>[]; file: string; sheet?: { headers: string[]; records: Record<string, string>[]; mapping: ColumnMapping } }
  | { kind: 'saving'; done: number; total: number }
  | { kind: 'done'; saved: number; failed: ImportRow<unknown>[]; notes?: ImportRow<unknown>[]; left?: number };

/**
 * Importing from a CSV file (owner, 2026-11-28): download the template, pick the file, review the
 * rows (each problem shown with its line), then save the valid ones one by one through the API.
 */
export function ImportDialog<T>({ spec, open, onClose }: { spec: ImportSpec<T>; open: boolean; onClose: () => void }) {
  const presence = usePresence(open ? spec : null);
  const titleId = useId();
  // While the rows are being saved the window cannot be closed (its close button is disabled too).
  const [busy, setBusy] = useState(false);
  if (!presence.mounted || !presence.value) return null;
  const closing = presence.state === 'closed';
  return (
    <ModalOverlay onClose={closing || busy ? undefined : onClose}>
      <div data-state={presence.state} className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-[100] backdrop-blur-sm" role="presentation">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          dir="rtl"
          data-state={presence.state}
          className="motion-dialog bg-[var(--c-surface)] rounded-surface border border-[var(--c-line)] shadow-2xl max-w-xl w-full max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden"
        >
          <Body
            key={(presence.value as ImportSpec<T>).templateName}
            spec={presence.value as ImportSpec<T>}
            closing={closing}
            onClose={onClose}
            titleId={titleId}
            onBusy={setBusy}
          />
        </div>
      </div>
    </ModalOverlay>
  );
}

const btn = 'motion-micro motion-press px-4 py-2 rounded-control text-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5';

function Body<T>({ spec, closing, onClose, titleId, onBusy }: { spec: ImportSpec<T>; closing: boolean; onClose: () => void; titleId: string; onBusy: (busy: boolean) => void }) {
  const [phase, setPhase] = useState<Phase>({ kind: 'pick' });
  const [opening, setOpening] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const openingRef = useRef(false);
  const runningRef = useRef(false);
  const stopRef = useRef(false);
  const [way, setWay] = useState<'file' | 'link'>('file');
  const fromLink = way === 'link';
  const LinkImport = spec.link;
  const confirmingRef = useRef<object | null>(null);
  const saving = phase.kind === 'saving' || opening;
  useEffect(() => {
    onBusy(saving);
    return () => onBusy(false);
  }, [saving, onBusy]);

  const [link, setLink] = useState('');
  const fields = fieldsOf(spec as ImportSpec<unknown>);

  const review = (file: string, headers: string[], records: Record<string, string>[], mapping: ColumnMapping) => {
    try {
      setPhase({ kind: 'review', rows: spec.read(applyMapping(records, fields, mapping)) as ImportRow<unknown>[], file, sheet: { headers, records, mapping } });
    } catch (e) {
      notify.error('تعذّر قراءة الملف', { description: errorMessage(e) });
    }
  };

  /** CoCo Orders' own file: its columns are known, and any other file is refused with the way out. */
  const openOwn = (name: string, sheet: SheetRows) => {
    // The template marks its required columns with a star.
    const plain = (h: string) => h.replace(/\s*\*$/, '').trim();
    const found = new Set(sheet.headers.map(plain));
    if (spec.headers.some((h) => !found.has(h)))
      return void notify.error('هذا ليس ملف كوكو أوردرز', { description: 'اضغط «تحميل ملف Excel»، واكتب منتجاتك فيه دون تغيير أسماء الأعمدة، ثم ارفعه.' });
    if (!sheet.records.length) return void notify.error('الملف فارغ', { description: 'اكتب منتجاتك في الصفحة الأولى من الملف.' });
    const records = sheet.records.map((r) => Object.fromEntries(Object.entries(r).map(([h, v]) => [plain(h), v])));
    setPhase({ kind: 'review', rows: spec.read(records) as ImportRow<unknown>[], file: name });
  };

  // Any CSV, Excel or Google Sheet: a saved mapping for this file shape first, then matching by
  // column names; the mapping step only when a required column is still unknown.
  const open = async (name: string, load: () => Promise<SheetRows>) => {
    if (openingRef.current) return;
    openingRef.current = true;
    setOpening(true);
    try {
      let sheet: SheetRows;
      try {
        sheet = await load();
      } catch (e) {
        // The Excel library's own errors are in English.
        const said = e instanceof Error && /[\u0600-\u06ff]/.test(e.message) ? e.message : 'تأكد أن الملف سليم، ومن نوع Excel (xlsx) أو CSV.';
        return void notify.error('تعذّر قراءة الملف', { description: said });
      }
      if (spec.ownTemplate) return openOwn(name, sheet);
      if (!sheet.records.length) return void notify.error('الملف فارغ');
      const mapping = (await loadSaved(spec.templateName, sheet.headers)) ?? autoMap(fields, sheet.headers);
      if (missingFields(fields, mapping).length) return setPhase({ kind: 'map', file: name, headers: sheet.headers, records: sheet.records, mapping, save: true });
      review(name, sheet.headers, sheet.records, mapping);
    } finally {
      openingRef.current = false;
      setOpening(false);
    }
  };
  const pick = (file: File | undefined) => (file ? open(file.name, () => readSheetFile(file)) : Promise.resolve());

  const confirmMap = (p: Extract<Phase, { kind: 'map' }>) => {
    if (confirmingRef.current === p) return;
    confirmingRef.current = p;
    const missing = missingFields(fields, p.mapping);
    if (missing.length) {
      confirmingRef.current = null;
      return void notify.warning('اختر عمود كل حقل مطلوب', { description: missing.map((f) => f.label).join('، ') });
    }
    if (p.save) {
      // Success is said only once the server kept the mapping (never both messages for one save).
      void saveMapping(spec.templateName, p.headers, p.mapping)
        .then(() => notify.success('تم حفظ ربط الأعمدة', { description: 'الملفات التي لها نفس الأعمدة تُقرأ مباشرة في المرة القادمة، لكل فريق المتجر.' }))
        .catch((e) => notify.error('تعذّر حفظ ربط الأعمدة', { description: errorMessage(e) }));
    }
    review(p.file, p.headers, p.records, p.mapping);
  };

  const ready = (r: ImportRow<unknown>) => r.value !== undefined && !r.error;
  const [leftOut, setLeftOut] = useState<Set<ImportRow<unknown>>>(new Set());
  const run = async (rows: ImportRow<unknown>[]) => {
    if (runningRef.current) return;
    runningRef.current = true;
    try {
      const valid = rows.filter(ready);
      const failed: ImportRow<unknown>[] = [];
      const notes: ImportRow<unknown>[] = [];
      // A save that throws (network loss, unexpected answer) counts as that item's error, so the
      // window never stays on "saving" with its close button disabled.
      const attempt = async (save: () => Promise<SaveResult>): Promise<SaveResult> => {
        try {
          return await save();
        } catch (e) {
          return errorMessage(e);
        }
      };
      const saveAll = spec.saveAll;
      if (saveAll) {
        // `saveAll` tells its own result; only a save that throws is told here.
        setPhase({ kind: 'saving', done: 0, total: valid.length });
        let error: string | undefined;
        try {
          error = await saveAll(valid.map((r) => r.value as T));
        } catch (e) {
          error = errorMessage(e);
          notify.error(`تعذّر حفظ ${countWords(valid.length, spec.noun, true)}`, { description: error });
        }
        const saved = error ? 0 : valid.length;
        setPhase({ kind: 'done', saved, failed: error ? [{ line: 0, label: spec.title, error }] : [] });
        return;
      }
      const save = spec.save;
      if (!save) {
        const failed = valid.map((r) => ({ ...r, error: 'لا توجد طريقة لحفظ هذه الصفوف.' }));
        setPhase({ kind: 'done', saved: 0, failed });
        notify.error(`تعذّر حفظ ${countWords(failed.length, spec.noun, true)}`, { description: 'التفاصيل في نافذة الاستيراد.' });
        return;
      }
      stopRef.current = false;
      let next = 0;
      let done = 0;
      setPhase({ kind: 'saving', done, total: valid.length });
      const saveNext = async () => {
        while (next < valid.length && !stopRef.current) {
          const row = valid[next++];
          const result = await attempt(() => save(row.value as T));
          if (typeof result === 'string') failed.push({ ...row, error: result });
          else if (result) notes.push({ ...row, error: result.note });
          setPhase({ kind: 'saving', done: ++done, total: valid.length });
        }
      };
      await Promise.all(Array.from({ length: spec.atOnce ?? 1 }, saveNext));
      const saved = done - failed.length;
      setPhase({ kind: 'done', saved, failed, notes, left: valid.length - done });
      if (saved) notify.success(`تم استيراد ${countWords(saved, spec.noun, true)}`);
      if (failed.length) notify.error(`تعذّر حفظ ${countWords(failed.length, spec.noun, true)}`, { description: 'التفاصيل في نافذة الاستيراد.' });
    } finally {
      runningRef.current = false;
    }
  };

  /** A row the merchant leaves out of the save, or takes back (review only). */
  const toggle = (row: ImportRow<unknown>) =>
    setLeftOut((had) => {
      const now = new Set(had);
      if (!now.delete(row)) now.add(row);
      return now;
    });

  const rowsList = (rows: ImportRow<unknown>[], choosing = false) => (
    <ul className="max-h-64 overflow-y-auto divide-y divide-[var(--c-line)] border border-[var(--c-line)] rounded-container">
      {rows.map((r, i) => (
        <li key={`${r.line}-${r.label}-${i}`} className="px-3 py-2 text-xs flex items-start justify-between gap-3">
          <span className="text-[var(--c-text)]">
            {!fromLink && <span className="text-[var(--c-muted)] font-mono">سطر {r.line}</span>} {r.label}
          </span>
          {r.error ? (
            <span className="text-rose-700 text-left">{r.error}</span>
          ) : ready(r) ? (
            choosing ? (
              <label className="shrink-0 flex items-center gap-1.5 text-[var(--c-text-2)] cursor-pointer">
                <input type="checkbox" checked={!leftOut.has(r)} onChange={() => toggle(r)} aria-label={`حفظ ${r.label}`} />
                حفظ
              </label>
            ) : (
              <span className="text-[var(--c-brand)] shrink-0">جاهز</span>
            )
          ) : (
            <span className="text-rose-700 shrink-0">لن يُحفظ</span>
          )}
        </li>
      ))}
    </ul>
  );

  const chosen = (rows: ImportRow<unknown>[]) => rows.filter((r) => ready(r) && !leftOut.has(r));
  const busy = phase.kind === 'saving' || opening;
  return (
    <>
      <header className="p-4 border-b border-[var(--c-line)] bg-[var(--c-brand-soft)] flex items-center justify-between gap-3">
        <h3 id={titleId} className="text-sm text-[var(--c-text)]">
          {spec.title}
        </h3>
        <button
          type="button"
          onClick={onClose}
          disabled={closing || busy}
          aria-label="إغلاق"
          className="motion-micro w-8 h-8 rounded-icon bg-[var(--c-surface)] border border-[var(--c-line-strong)] flex items-center justify-center text-[var(--c-text)] cursor-pointer disabled:opacity-50"
        >
          <X className="w-4 h-4" />
        </button>
      </header>

      <div className="p-4 space-y-3 overflow-y-auto">
        {phase.kind === 'pick' && LinkImport && (
          <div role="group" aria-label="طريقة الاستيراد" className="grid grid-cols-2 gap-2">
            {(
              [
                ['file', FileSpreadsheet, 'ملف Excel'],
                ['link', Link2, 'رابط متجرك السابق'],
              ] as const
            ).map(([id, Icon, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={way === id}
                onClick={() => setWay(id)}
                disabled={opening}
                className={cn(
                  btn,
                  'justify-center border',
                  way === id ? 'border-[var(--c-brand)] bg-[var(--c-brand-soft)] text-[var(--c-text)]' : 'border-[var(--c-line-strong)] text-[var(--c-text-2)]',
                )}
              >
                <Icon className="w-4 h-4" />
                {label}
              </button>
            ))}
          </div>
        )}

        {phase.kind === 'pick' && LinkImport && way === 'link' && (
          <LinkImport onRows={(from, rows) => setPhase({ kind: 'review', rows: rows as ImportRow<unknown>[], file: from })} />
        )}

        {phase.kind === 'pick' && way === 'file' && (
          <>
            <p className="text-xs text-[var(--c-text-2)] leading-relaxed">{spec.hint}</p>
            {!spec.ownTemplate && <p className="text-[11px] text-[var(--c-muted)]">الأعمدة: {spec.headers.join('، ')}.</p>}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={closing || opening}
                onClick={() =>
                  spec.ownTemplate
                    ? void spec.ownTemplate().catch(() => notify.error('تعذّر تحميل الملف', { description: 'حاول مرة أخرى.' }))
                    : downloadCsvTemplate(spec.templateName, spec.headers, spec.example)
                }
                className={`${btn} bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-[var(--c-text)] hover:bg-[var(--c-brand-soft)]`}
              >
                <Download className="w-4 h-4" />
                {spec.ownTemplate ? 'تحميل ملف Excel' : 'تحميل ملف القالب'}
              </button>
              <button
                type="button"
                disabled={closing || opening}
                onClick={() => input.current?.click()}
                className={`${btn} bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)]`}
              >
                <FileUp className="w-4 h-4" />
                {spec.ownTemplate ? 'رفع الملف بعد تعبئته' : 'اختيار ملف Excel أو CSV'}
              </button>
              <input
                ref={input}
                type="file"
                accept={`${spec.ownTemplate ? '' : '.csv,text/csv,'}.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`}
                className="hidden"
                onChange={(e) => void pick(e.target.files?.[0]).finally(() => (e.target.value = ''))}
              />
            </div>
            {!spec.ownTemplate && (
              <>
                <p className="text-[11px] text-[var(--c-muted)]">أي ترتيب أو أسماء للأعمدة: يتعرف CoCo Orders عليها، ويسألك فقط عن عمود لم يعرفه.</p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (link.trim()) void open('Google Sheets', () => readGoogleSheet(link.trim()));
                  }}
                  className="flex gap-2"
                >
                  <input
                    value={link}
                    onChange={(e) => setLink(e.target.value)}
                    dir="ltr"
                    aria-label="رابط Google Sheets"
                    disabled={closing || opening}
                    placeholder="أو الصق رابط Google Sheets"
                    className="flex-1 h-9 px-3 rounded-control border border-[var(--c-line)] text-xs"
                  />
                  <button
                    type="submit"
                    disabled={closing || opening || !link.trim()}
                    className={`${btn} bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-[var(--c-text)] hover:bg-[var(--c-brand-soft)]`}
                  >
                    فتح الرابط
                  </button>
                </form>
              </>
            )}
            {opening && (
              <p className="flex items-center gap-2 text-xs text-[var(--c-text-2)]" role="status">
                <DotsSpinner className="text-[var(--c-brand)]" /> جارٍ قراءة الملف
              </p>
            )}
          </>
        )}

        {phase.kind === 'map' && (
          <>
            <p className="text-xs text-[var(--c-text-2)] leading-relaxed">{phase.file}: اختر من أعمدة ملفك العمود المقابل لكل حقل. الحقول التي عليها * مطلوبة.</p>
            <div className="space-y-2">
              {fields.map((f) => (
                <label key={f.key} className="flex items-center gap-3 text-xs">
                  <span className="w-36 shrink-0 text-[var(--c-text)]">
                    {f.label}
                    {f.required && <span className="text-rose-700"> *</span>}
                  </span>
                  <SearchSelect
                    value={phase.mapping[f.key] ?? ''}
                    onChange={(v) => setPhase({ ...phase, mapping: { ...phase.mapping, [f.key]: v } })}
                    options={[{ value: '', label: 'لا يوجد في الملف' }, ...phase.headers.map((h) => ({ value: h, label: `${h} (مثال: ${phase.records[0]?.[h] || 'فارغ'})` }))]}
                    label={f.label}
                    invalid={f.required && !phase.mapping[f.key]}
                    className="flex-1"
                  />
                </label>
              ))}
            </div>
            <label className="flex items-center gap-2 text-xs text-[var(--c-text)]">
              <input type="checkbox" checked={phase.save} onChange={(e) => setPhase({ ...phase, save: e.target.checked })} />
              احفظ هذا الربط للملفات التي لها نفس الأعمدة
            </label>
          </>
        )}

        {phase.kind === 'review' && (
          <>
            <p className="text-xs text-[var(--c-text-2)]">
              {phase.file}: {chosen(phase.rows).length} جاهز للحفظ
              {phase.rows.some((r) => !ready(r)) && `، و${phase.rows.filter((r) => !ready(r)).length} به مشكلة لن يُحفظ`}.
            </p>
            {rowsList(phase.rows, true)}
          </>
        )}

        {phase.kind === 'saving' && (
          <div className="flex items-center gap-3 text-xs text-[var(--c-text-2)] py-4">
            <DotsSpinner className="text-[var(--c-brand)]" />
            جارٍ الحفظ: {phase.done} من {phase.total}
          </div>
        )}

        {phase.kind === 'done' && (
          <>
            <p className="text-xs text-[var(--c-text)]">
              تم حفظ {countWords(phase.saved, spec.noun, true)}.{!!phase.left && ` توقف الحفظ قبل ${countWords(phase.left, spec.noun, true)}، وإعادة الاستيراد تكمل الباقي.`}
              {phase.failed.length > 0 && ` تعذّر حفظ ${phase.failed.length}:`}
            </p>
            {phase.failed.length > 0 && rowsList(phase.failed)}
            {!!phase.notes?.length && (
              <>
                <p className="text-xs text-[var(--c-text)]">تم حفظ هذه العناصر، ويبقى إكمالها:</p>
                {rowsList(phase.notes)}
              </>
            )}
          </>
        )}
      </div>

      <footer className="p-4 border-t border-[var(--c-line)] flex items-center justify-end gap-2">
        {phase.kind === 'map' && (
          <>
            <button
              type="button"
              onClick={() => setPhase({ kind: 'pick' })}
              disabled={closing}
              className={`${btn} bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-[var(--c-text)] hover:bg-[var(--c-brand-soft)]`}
            >
              {fromLink ? 'رجوع' : 'ملف آخر'}
            </button>
            <button
              type="button"
              onClick={() => confirmMap(phase)}
              disabled={closing}
              className={`${btn} bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)]`}
            >
              متابعة
            </button>
          </>
        )}
        {phase.kind === 'review' && (
          <>
            <button
              type="button"
              onClick={() => setPhase({ kind: 'pick' })}
              disabled={closing}
              className={`${btn} bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-[var(--c-text)] hover:bg-[var(--c-brand-soft)]`}
            >
              {fromLink ? 'رجوع' : 'ملف آخر'}
            </button>
            {/* The merchant can always correct which column is which, not only when one is unknown. */}
            {phase.sheet && (
              <button
                type="button"
                onClick={() => phase.sheet && setPhase({ kind: 'map', file: phase.file, ...phase.sheet, save: true })}
                disabled={closing}
                className={`${btn} bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-[var(--c-text)] hover:bg-[var(--c-brand-soft)]`}
              >
                تعديل ربط الأعمدة
              </button>
            )}
          </>
        )}
        {phase.kind === 'review' && (
          <button
            type="button"
            onClick={() => void run(chosen(phase.rows))}
            disabled={closing || !chosen(phase.rows).length}
            className={`${btn} bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)]`}
          >
            حفظ {countWords(chosen(phase.rows).length, spec.noun, true)}
          </button>
        )}
        {phase.kind === 'saving' && !spec.saveAll && (
          <button
            type="button"
            onClick={() => (stopRef.current = true)}
            className={`${btn} bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-[var(--c-text)] hover:bg-[var(--c-brand-soft)]`}
          >
            إيقاف
          </button>
        )}
        {phase.kind === 'done' && (
          <button type="button" onClick={onClose} disabled={closing} className={`${btn} bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)]`}>
            تم
          </button>
        )}
      </footer>
    </>
  );
}

/** The toolbar's "استيراد من ملف" button with its window (white button beside the create button). */
export function ImportButton<T>({ spec }: { spec: ImportSpec<T> }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="motion-micro motion-press w-full md:w-auto justify-center bg-[var(--c-surface)] hover:bg-[var(--c-brand-soft)] border border-[var(--c-line-strong)] text-[var(--c-text)] text-xs px-4 py-2 rounded-control flex items-center gap-1.5 cursor-pointer"
      >
        <FileUp className="w-3.5 h-3.5" />
        <span>{spec.button ?? 'استيراد من ملف'}</span>
      </button>
      <ImportDialog spec={spec} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
