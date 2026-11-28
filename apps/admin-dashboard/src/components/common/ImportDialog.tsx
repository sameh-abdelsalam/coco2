import { useRef, useState } from 'react';
import { Download, FileUp, X } from 'lucide-react';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { usePresence } from '@/hooks/use-presence';
import { csvRecords, downloadCsvTemplate } from '@/lib/csv';
import { notify } from '@/lib/notify';

/** One row read from the file: what will be saved, or why it cannot be. */
export interface ImportRow<T> {
  /** Line number in the file (the header is line 1). */
  line: number;
  label: string;
  value?: T;
  error?: string;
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
  /** Saves one item; returns the error message, or undefined. */
  save: (value: T) => Promise<string | undefined>;
  /** Word for the items in messages, for example "منتج". */
  noun: string;
}

type Phase = { kind: 'pick' } | { kind: 'review'; rows: ImportRow<unknown>[]; file: string } | { kind: 'saving'; done: number; total: number } | { kind: 'done'; saved: number; failed: ImportRow<unknown>[] };

/**
 * Importing from a CSV file (owner, 2026-11-28): download the template, pick the file, review the
 * rows (each problem shown with its line), then save the valid ones one by one through the API.
 */
export function ImportDialog<T>({ spec, open, onClose }: { spec: ImportSpec<T>; open: boolean; onClose: () => void }) {
  const presence = usePresence(open ? spec : null);
  if (!presence.mounted || !presence.value) return null;
  return (
    <ModalOverlay>
      <div data-state={presence.state} className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-[100] backdrop-blur-sm" role="presentation">
        <div role="dialog" aria-modal="true" dir="rtl" data-state={presence.state} className="motion-dialog bg-white rounded-surface border border-[#C8C8C8] shadow-2xl max-w-xl w-full max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden">
          <Body spec={presence.value as ImportSpec<T>} closing={presence.state === 'closed'} onClose={onClose} />
        </div>
      </div>
    </ModalOverlay>
  );
}

const btn = 'motion-micro motion-press px-4 py-2 rounded-control text-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5';

function Body<T>({ spec, closing, onClose }: { spec: ImportSpec<T>; closing: boolean; onClose: () => void }) {
  const [phase, setPhase] = useState<Phase>({ kind: 'pick' });
  const input = useRef<HTMLInputElement>(null);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (!/\.(csv|txt)$/i.test(file.name)) return void notify.error('الملف ليس CSV', { description: 'احفظ الملف من Excel بصيغة CSV UTF-8 ثم اختره.' });
    const { headers, records } = csvRecords(await file.text());
    const missing = spec.headers.filter((h, i) => i < 2 && !headers.includes(h));
    if (missing.length) return void notify.error('أعمدة ناقصة في الملف', { description: `استخدم ملف القالب. الناقص: ${missing.join('، ')}` });
    if (!records.length) return void notify.error('الملف فارغ');
    setPhase({ kind: 'review', rows: spec.read(records) as ImportRow<unknown>[], file: file.name });
  };

  const run = async (rows: ImportRow<unknown>[]) => {
    const valid = rows.filter((r) => r.value !== undefined && !r.error);
    const failed: ImportRow<unknown>[] = [];
    for (let i = 0; i < valid.length; i++) {
      setPhase({ kind: 'saving', done: i, total: valid.length });
      const error = await spec.save(valid[i].value as T);
      if (error) failed.push({ ...valid[i], error });
    }
    const saved = valid.length - failed.length;
    setPhase({ kind: 'done', saved, failed });
    if (saved) notify.success(`تم استيراد ${saved} ${spec.noun}`);
    if (failed.length) notify.error(`تعذّر حفظ ${failed.length} ${spec.noun}`, { description: 'التفاصيل في نافذة الاستيراد.' });
  };

  const rowsList = (rows: ImportRow<unknown>[]) => (
    <ul className="max-h-64 overflow-y-auto divide-y divide-[#C8C8C8] border border-[#C8C8C8] rounded-container">
      {rows.map((r) => (
        <li key={`${r.line}-${r.label}`} className="px-3 py-2 text-xs flex items-start justify-between gap-3">
          <span className="text-[#333333]">
            <span className="text-[#737373] font-mono">سطر {r.line}</span> {r.label}
          </span>
          {r.error ? <span className="text-rose-700 text-left">{r.error}</span> : <span className="text-[#15803D] shrink-0">جاهز</span>}
        </li>
      ))}
    </ul>
  );

  const busy = phase.kind === 'saving';
  return (
    <>
      <header className="p-4 border-b border-[#C8C8C8] bg-[#EAF7F0] flex items-center justify-between gap-3">
        <h3 className="text-sm text-[#333333]">{spec.title}</h3>
        <button type="button" onClick={onClose} disabled={closing || busy} aria-label="إغلاق" className="motion-micro w-8 h-8 rounded-icon bg-white border border-[#A8A8A8] flex items-center justify-center text-[#333333] cursor-pointer disabled:opacity-50">
          <X className="w-4 h-4" />
        </button>
      </header>

      <div className="p-4 space-y-3 overflow-y-auto">
        {phase.kind === 'pick' && (
          <>
            <p className="text-xs text-[#555555] leading-relaxed">{spec.hint}</p>
            <p className="text-[11px] text-[#737373]">الأعمدة: {spec.headers.join('، ')}.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => downloadCsvTemplate(spec.templateName, spec.headers, spec.example)} className={`${btn} bg-white border border-[#A8A8A8] text-[#333333] hover:bg-[#EAF7F0]`}>
                <Download className="w-4 h-4" />
                تحميل ملف القالب
              </button>
              <button type="button" onClick={() => input.current?.click()} className={`${btn} bg-[#0F9D58] text-white hover:bg-[#0B5E3B]`}>
                <FileUp className="w-4 h-4" />
                اختيار ملف CSV
              </button>
              <input ref={input} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => void pick(e.target.files?.[0]).finally(() => (e.target.value = ''))} />
            </div>
          </>
        )}

        {phase.kind === 'review' && (
          <>
            <p className="text-xs text-[#555555]">
              {phase.file}: {phase.rows.filter((r) => !r.error).length} جاهز للحفظ
              {phase.rows.some((r) => r.error) && `، و${phase.rows.filter((r) => r.error).length} به مشكلة لن يُحفظ`}.
            </p>
            {rowsList(phase.rows)}
          </>
        )}

        {phase.kind === 'saving' && (
          <div className="flex items-center gap-3 text-xs text-[#555555] py-4">
            <DotsSpinner className="text-[#0F9D58]" />
            جارٍ الحفظ: {phase.done} من {phase.total}
          </div>
        )}

        {phase.kind === 'done' && (
          <>
            <p className="text-xs text-[#333333]">
              تم حفظ {phase.saved} {spec.noun}.{phase.failed.length > 0 && ` تعذّر حفظ ${phase.failed.length}:`}
            </p>
            {phase.failed.length > 0 && rowsList(phase.failed)}
          </>
        )}
      </div>

      <footer className="p-4 border-t border-[#C8C8C8] flex items-center justify-end gap-2">
        {phase.kind === 'review' && (
          <button type="button" onClick={() => setPhase({ kind: 'pick' })} disabled={closing} className={`${btn} bg-white border border-[#A8A8A8] text-[#333333] hover:bg-[#EAF7F0]`}>
            ملف آخر
          </button>
        )}
        {phase.kind === 'review' && (
          <button
            type="button"
            onClick={() => void run(phase.rows)}
            disabled={closing || !phase.rows.some((r) => !r.error)}
            className={`${btn} bg-[#0F9D58] text-white hover:bg-[#0B5E3B]`}
          >
            حفظ {phase.rows.filter((r) => !r.error).length} {spec.noun}
          </button>
        )}
        {phase.kind === 'done' && (
          <button type="button" onClick={onClose} disabled={closing} className={`${btn} bg-[#0F9D58] text-white hover:bg-[#0B5E3B]`}>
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
        className="motion-micro motion-press w-full md:w-auto justify-center bg-white hover:bg-[#EAF7F0] border border-[#A8A8A8] text-[#333333] text-xs px-4 py-2 rounded-control flex items-center gap-1.5 cursor-pointer"
      >
        <FileUp className="w-3.5 h-3.5" />
        <span>استيراد من ملف</span>
      </button>
      <ImportDialog spec={spec} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
