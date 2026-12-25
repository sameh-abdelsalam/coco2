import { countWords } from '@/lib/count-words';
import { useEffect, useId, useRef, useState } from 'react';
import { Printer } from 'lucide-react';
import { cn } from 'cn';
import { ModalOverlay } from '@/components/ui/modal-overlay';
import { usePresence } from '@/hooks/use-presence';
import { SHEET_PAPERS, WAYBILL_PAPERS, loadPrintPrefs, savePrintPrefs, type SheetPaper, type WaybillPaper } from '@/lib/print/paper';

type Kind = 'waybill' | 'sheet';
type Pending = { kind: Kind; count: number; resolve: (paper: string | null) => void };

let open: ((p: Pending) => void) | null = null;

/**
 * Asks which paper to print on (thermal label, A6, A5, A4 with 4 per page, receipt roll ...),
 * starting from the last choice on this device. Resolves with the paper, or null when cancelled.
 */
export function choosePaper(kind: 'waybill', count: number): Promise<WaybillPaper | null>;
export function choosePaper(kind: 'sheet', count: number): Promise<SheetPaper | null>;
export function choosePaper(kind: Kind, count: number): Promise<string | null> {
  return new Promise((resolve) => (open ? open({ kind, count, resolve }) : resolve(loadPrintPrefs()[kind])));
}

/** The one paper window, mounted once in the app shell. */
export function PrintPaperPrompt() {
  const [pending, setPending] = useState<Pending | null>(null);
  const presence = usePresence(pending);
  const [choice, setChoice] = useState('');
  const titleId = useId();
  // The open request, so a second print asked while one is open cancels the first one instead of
  // leaving its caller waiting forever.
  const current = useRef<Pending | null>(null);

  useEffect(() => {
    open = (p) => {
      current.current?.resolve(null);
      current.current = p;
      setChoice(loadPrintPrefs()[p.kind]);
      setPending(p);
    };
    return () => {
      open = null;
      current.current?.resolve(null);
      current.current = null;
    };
  }, []);

  if (!presence.mounted) return null;
  const closing = presence.state === 'closed';
  const req = presence.value;
  const papers = req.kind === 'waybill' ? WAYBILL_PAPERS : SHEET_PAPERS;

  const finish = (paper: string | null) => {
    if (paper) savePrintPrefs({ ...loadPrintPrefs(), [req.kind]: paper });
    pending?.resolve(paper);
    current.current = null;
    setPending(null);
  };

  return (
    <ModalOverlay onClose={closing ? undefined : () => finish(null)}>
      <div data-state={presence.state} className="motion-backdrop fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-[120] backdrop-blur-sm" role="presentation">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          dir="rtl"
          data-state={presence.state}
          className="motion-dialog bg-[var(--c-surface)] rounded-surface border border-[var(--c-line)] shadow-2xl max-w-md w-full overflow-hidden"
        >
          <header className="p-4 border-b border-[var(--c-line)] bg-[var(--c-brand-soft)] flex items-center gap-2">
            <Printer className="w-4 h-4 text-[var(--c-brand)]" />
            <h3 id={titleId} className="text-sm font-bold text-[var(--c-text)]">
              {req.kind === 'waybill' ? `طباعة ${countWords(req.count, 'waybill', true)}` : 'طباعة كشف المندوب'}
            </h3>
          </header>
          <div className="p-4 space-y-3">
            <p className="text-xs text-[var(--c-text-2)]">اختر مقاس الورق حسب طابعتك. يُحفظ اختيارك على هذا الجهاز، وفي نافذة الطباعة اختر الطابعة نفسها أو «حفظ كملف PDF».</p>
            <div role="radiogroup" aria-label="مقاس الورق" className="space-y-1.5">
              {papers.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={choice === p.id}
                  onClick={() => setChoice(p.id)}
                  className={cn(
                    'motion-micro w-full text-right p-2.5 rounded-control border cursor-pointer',
                    choice === p.id ? 'border-[var(--c-brand)] bg-[var(--c-brand-soft)]' : 'border-[var(--c-line)] bg-[var(--c-surface)] hover:bg-[var(--c-brand-soft)]',
                  )}
                >
                  <span className="block text-sm text-[var(--c-text)]">{p.label}</span>
                  <span className="block text-[11px] text-[var(--c-muted)]">{p.hint}</span>
                </button>
              ))}
            </div>
          </div>
          <footer className="p-4 border-t border-[var(--c-line)] flex justify-end gap-2">
            <button
              type="button"
              disabled={closing}
              onClick={() => finish(null)}
              className="motion-micro px-4 py-2 rounded-control border border-[var(--c-line-strong)] bg-[var(--c-surface)] text-sm text-[var(--c-text)] cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="button"
              disabled={closing || !choice}
              onClick={() => finish(choice)}
              className="motion-micro motion-press inline-flex items-center gap-1.5 px-5 py-2 rounded-control bg-[var(--c-brand)] hover:bg-[var(--c-brand-hover)] text-[var(--c-on-brand)] text-sm font-bold cursor-pointer disabled:opacity-50"
            >
              <Printer className="w-4 h-4" />
              طباعة
            </button>
          </footer>
        </div>
      </div>
    </ModalOverlay>
  );
}
