import { useEffect, useId, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import { api, errorMessage } from '@/lib/api/client';
import { notify } from '@/lib/notify';

/** One column of an export: its original header, the name written in the file, and if it is kept. */
export interface ExportColumn {
  header: string;
  name: string;
  keep: boolean;
}

export type ExportFormat = 'csv' | 'xlsx';
export interface ExportChoice {
  columns: ExportColumn[];
  format: ExportFormat;
}
type Pending = { file: string; headers: string[]; resolve: (choice: ExportChoice | null) => void };
let open: ((p: Pending) => void) | null = null;

const target = (file: string) => `export:${file.replace(/\.csv$/i, '')}`;

/** The saved shape of an export (flexible import plan, phase 5), from the import templates API. */
async function loadShape(file: string, headers: string[]): Promise<ExportColumn[]> {
  const plain = headers.map((h) => ({ header: h, name: h, keep: true }));
  try {
    const res = await api<{ data: { mapping: Record<string, string> } }>('GET', `/admin/import-templates?target=${encodeURIComponent(target(file))}&fingerprint=default`);
    const saved = Object.entries(res.data.mapping)
      .map(([header, v]) => ({ header, order: Number(v.split('|')[0]), name: v.split('|').slice(1).join('|') }))
      .filter((s) => headers.includes(s.header))
      .sort((a, b) => a.order - b.order);
    const kept = saved.map((s) => ({ header: s.header, name: s.name || s.header, keep: true }));
    return [...kept, ...headers.filter((h) => !saved.some((s) => s.header === h)).map((h) => ({ header: h, name: h, keep: false }))];
  } catch {
    return plain;
  }
}

/**
 * Before a file is downloaded: which columns, in which order, under which names (a company's
 * upload sheet, for example). The choice can be saved for this export and comes back next time.
 * Resolves null when the window is closed.
 */
export function chooseExportColumns(file: string, headers: string[]): Promise<ExportChoice | null> {
  return new Promise((resolve) => (open ? open({ file, headers, resolve }) : resolve({ columns: headers.map((h) => ({ header: h, name: h, keep: true })), format: 'csv' })));
}

/** The one export window, mounted once in the app shell. */
export function ExportColumnsPrompt() {
  const [pending, setPending] = useState<Pending | null>(null);
  const [cols, setCols] = useState<ExportColumn[]>([]);
  const [save, setSave] = useState(false);
  const [format, setFormat] = useState<ExportFormat>('xlsx');
  const presence = usePresence(pending);
  const titleId = useId();
  // The export whose saved shape may still be loading: a late answer for an export that was
  // closed (or replaced by another one) must not overwrite the columns on screen.
  const current = useRef<Pending | null>(null);

  useEffect(() => {
    open = (p) => {
      current.current?.resolve(null);
      current.current = p;
      setSave(false);
      setCols(p.headers.map((h) => ({ header: h, name: h, keep: true })));
      setPending(p);
      void loadShape(p.file, p.headers).then((shape) => current.current === p && setCols(shape));
    };
    return () => {
      open = null;
      current.current?.resolve(null);
      current.current = null;
    };
  }, []);

  const close = (result: ExportChoice | null) => {
    pending?.resolve(result);
    current.current = null;
    setPending(null);
  };

  const move = (i: number, d: -1 | 1) =>
    setCols((c) => {
      const j = i + d;
      if (j < 0 || j >= c.length) return c;
      const next = [...c];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const confirm = () => {
    if (!pending) return;
    const kept = cols.filter((c) => c.keep);
    if (!kept.length) return void notify.warning('اختر عمودًا واحدًا على الأقل');
    if (save) {
      const mapping = Object.fromEntries(kept.map((c, i) => [c.header, `${i}|${c.name.trim() || c.header}`]));
      void api('PUT', '/admin/import-templates', { target: target(pending.file), fingerprint: 'default', name: pending.file, mapping })
        .then(() => notify.success('تم حفظ شكل الملف', { description: 'يُستخدم تلقائيًا في التصدير القادم.' }))
        .catch((e) => notify.error('تعذّر حفظ شكل الملف', { description: errorMessage(e) }));
    }
    close({ columns: kept, format });
  };

  if (!presence.mounted || !presence.value) return null;
  const closing = presence.state === 'closed';
  return (
    <ModalOverlay onClose={closing ? undefined : () => close(null)}>
      <div data-state={presence.state} className="motion-backdrop fixed inset-0 bg-black/20 flex items-center justify-center p-4 z-[100] backdrop-blur-md" role="presentation">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          dir="rtl"
          data-state={presence.state}
          className="motion-dialog bg-white rounded-surface border border-[#D4D4D4] shadow-2xl max-w-lg w-full max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden"
        >
          <header className="p-4 border-b border-[#D4D4D4] bg-[#F2F2F2] flex items-center justify-between gap-3">
            <h3 id={titleId} className="text-sm text-[#000000]">
              أعمدة الملف
            </h3>
            <button
              type="button"
              onClick={() => close(null)}
              disabled={closing}
              aria-label="إغلاق"
              className="motion-micro w-8 h-8 rounded-icon bg-white border border-[#1ED760] flex items-center justify-center text-[#000000] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </header>
          <div className="p-4 space-y-2 overflow-y-auto">
            <p className="text-xs text-[#000000]">اختر الأعمدة وترتيبها، وغيّر اسم أي عمود ليطابق الشيت الذي تحتاجه (مثل شيت شركة الشحن).</p>
            {cols.map((c, i) => (
              <div key={c.header} className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={c.keep}
                  onChange={(e) => setCols((all) => all.map((x, k) => (k === i ? { ...x, keep: e.target.checked } : x)))}
                  aria-label={`تضمين ${c.header}`}
                />
                <input
                  value={c.name}
                  disabled={!c.keep}
                  onChange={(e) => setCols((all) => all.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))}
                  className="flex-1 h-8 px-2 rounded-control border border-[#D4D4D4] text-xs disabled:opacity-50"
                />
                <button
                  type="button"
                  onClick={() => move(i, -1)}
                  disabled={i === 0}
                  aria-label="أعلى"
                  className="motion-micro p-1.5 rounded-icon border border-[#1ED760] bg-white disabled:opacity-40 cursor-pointer"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => move(i, 1)}
                  disabled={i === cols.length - 1}
                  aria-label="أسفل"
                  className="motion-micro p-1.5 rounded-icon border border-[#1ED760] bg-white disabled:opacity-40 cursor-pointer"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
            <div className="flex items-center gap-2 text-xs pt-2">
              <span className="text-[#000000]">صيغة الملف:</span>
              {(
                [
                  ['xlsx', 'Excel'],
                  ['csv', 'CSV'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFormat(id)}
                  className={`motion-micro px-3 py-1 rounded-control border cursor-pointer ${format === id ? 'bg-[#1DB954] text-[#000000] border-[#1DB954]' : 'bg-white text-[#000000] border-[#1ED760]'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-xs text-[#000000] pt-2">
              <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} />
              احفظ هذا الشكل لهذا التصدير
            </label>
          </div>
          <footer className="p-4 border-t border-[#D4D4D4] flex justify-end gap-2">
            <button
              type="button"
              onClick={() => close(null)}
              disabled={closing}
              className="motion-micro motion-press px-4 py-2 rounded-control text-xs bg-white border border-[#1ED760] text-[#000000] cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="button"
              onClick={confirm}
              disabled={closing}
              className="motion-micro motion-press px-4 py-2 rounded-control text-xs bg-[#1DB954] text-[#000000] hover:bg-[#1ED760] cursor-pointer"
            >
              تنزيل الملف
            </button>
          </footer>
        </div>
      </div>
    </ModalOverlay>
  );
}
