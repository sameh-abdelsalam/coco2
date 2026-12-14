import { useCallback, useEffect, useState } from 'react';
import { Eye, History, RotateCcw, Send, Store, Trash2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { ConfirmDialog, DetailsTable, StatusNote } from '@/components/data-table';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { TablePagination } from '@/components/common/table-pagination';
import { api, errorMessage } from '@/lib/api/client';
import { notify } from '@/lib/notify';
import { cairoFormat } from '@/lib/order-dates';
import { DateLines } from '@/components/common/DateLines';

interface Entry {
  id: string;
  label: 'original' | 'publish' | 'rollback' | 'reset' | 'restore' | 'save';
  at: string;
  sections: number;
  builtIn: boolean;
  current: boolean;
  previewUrl: string;
}

interface DraftState {
  draft: { savedAt: string; previewUrl: string; previewUntil: string } | null;
  hasLive: boolean;
}

const LABELS: Record<Entry['label'], string> = {
  original: 'التصميم الأصلي',
  publish: 'نشر تصميم جديد',
  rollback: 'رجوع إلى تصميم سابق',
  reset: 'رجوع إلى التصميم الأصلي',
  restore: 'استعادة نسخة من السجل',
  save: 'تغيير التصميم',
};

const timeFmt = cairoFormat({ timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', year: 'numeric', hour: 'numeric', minute: '2-digit' });

const iconBtn =
  'motion-micro motion-press inline-flex items-center gap-1 h-8 px-2 rounded-control text-xs border border-[var(--c-line)] bg-[var(--c-surface)] text-[var(--c-text)] cursor-pointer disabled:opacity-50';
const publishBtn =
  'motion-micro motion-press inline-flex items-center gap-1 h-8 px-2 rounded-control text-xs bg-[var(--c-brand)] text-[var(--c-on-brand)] hover:bg-[var(--c-brand-hover)] cursor-pointer disabled:opacity-50';

type Ask = { kind: 'restore'; entry: Entry } | { kind: 'publish' | 'discard' | 'reset' };

const ASK: Record<Ask['kind'], { title: string; label: string; done: string; destructive?: boolean }> = {
  restore: { title: 'الرجوع إلى هذه النسخة', label: 'الرجوع إلى هذه النسخة', done: 'عاد المتجر إلى هذه النسخة' },
  publish: { title: 'نشر التصميم الجديد', label: 'نشر التصميم', done: 'نُشر التصميم الجديد على المتجر' },
  discard: { title: 'حذف التصميم الجديد', label: 'حذف', done: 'حُذف التصميم الجديد', destructive: true },
  reset: { title: 'الرجوع إلى التصميم الأصلي', label: 'الرجوع إلى التصميم الأصلي', done: 'عاد المتجر إلى تصميمه الأصلي' },
};

function askText(a: Ask): string {
  if (a.kind === 'restore') return `يظهر المتجر للعملاء بتصميم ${timeFmt.format(new Date(a.entry.at))} فورًا. يبقى التصميم الحالي في السجل، ويمكن الرجوع إليه.`;
  if (a.kind === 'publish') return 'يظهر التصميم الجديد لكل العملاء فورًا. يبقى التصميم الحالي في السجل، ويمكن الرجوع إليه.';
  if (a.kind === 'discard') return 'يُحذف التصميم الجديد ورابط معاينته، ويبقى المتجر كما هو.';
  return 'يعود المتجر إلى تصميمه الأصلي كاملًا، ويبقى التصميم الحالي في السجل.';
}

/**
 * Every design of the store in one table, newest first (owner 2026-12-09): a new design an AI tool
 * saved waits on top for approval (preview, publish, delete); below it every design the store
 * showed, each with its preview and a way back. Going back is itself a new entry, so nothing is lost.
 */
const PER_PAGE = 10;

export function DesignHistoryCard({ version, onChanged }: { version: number; onChanged: () => void }) {
  const [list, setList] = useState<Entry[] | null>(null);
  const [state, setState] = useState<DraftState>({ draft: null, hasLive: false });
  const [asking, setAsking] = useState<Ask | null>(null);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');

  const reload = useCallback(async () => {
    try {
      const [h, d] = await Promise.all([api<{ data: Entry[] }>('GET', '/admin/theme/history'), api<DraftState>('GET', '/admin/theme/draft')]);
      setList(h.data);
      setState(d);
      setFailed('');
    } catch (e) {
      // Keep what was known; with nothing known the card says it failed, never that the
      // design never changed.
      setFailed(errorMessage(e));
    }
  }, []);
  useEffect(() => void reload(), [reload, version]);

  const previewDraft = async () => {
    const d = state.draft;
    if (!d) return;
    let url = d.previewUrl;
    // An expired link is renewed first, so the button always opens the new design.
    if (new Date(d.previewUntil).getTime() < Date.now()) {
      try {
        url = (await api<{ previewUrl: string }>('POST', '/admin/theme/draft/preview')).previewUrl;
      } catch (e) {
        return notify.error('تعذّر تجهيز رابط المعاينة', { description: errorMessage(e) });
      }
    }
    window.open(url, '_blank', 'noopener');
  };

  const run = async (a: Ask) => {
    setAsking(null);
    setBusy(true);
    try {
      if (a.kind === 'restore') await api('POST', `/admin/theme/history/${a.entry.id}/restore`);
      if (a.kind === 'publish') await api('POST', '/admin/theme/draft/publish');
      if (a.kind === 'discard') await api('DELETE', '/admin/theme/draft');
      if (a.kind === 'reset') await api('POST', '/admin/theme/reset');
      notify.success(ASK[a.kind].done);
    } catch (err) {
      notify.error('تعذّر تنفيذ الإجراء', { description: errorMessage(err) });
    } finally {
      setBusy(false);
      onChanged();
    }
  };

  const d = state.draft;
  const rows = (list ?? []).map((e) => [
    <DateLines key="at" text={timeFmt.format(new Date(e.at))} />,
    e.label === 'original' && !e.builtIn ? 'التصميم قبل بدء السجل' : (LABELS[e.label] ?? e.label),
    e.current ? 'المنشور الآن' : e.builtIn ? 'التصميم الأصلي للمتجر' : `${e.sections} قسم`,
    <a key="p" href={e.previewUrl} target="_blank" rel="noopener noreferrer" className={iconBtn}>
      <Eye className="w-3.5 h-3.5" />
      معاينة
    </a>,
    e.current ? (
      <span key="r" className="text-[var(--c-muted)]">
        الحالية
      </span>
    ) : (
      <button key="r" type="button" className={iconBtn} disabled={busy} onClick={() => setAsking({ kind: 'restore', entry: e })}>
        <RotateCcw className="w-3.5 h-3.5" />
        رجوع
      </button>
    ),
  ]);
  if (d)
    rows.unshift([
      <DateLines key="at" text={timeFmt.format(new Date(d.savedAt))} />,
      'تصميم جديد ينتظر موافقتك',
      'لا يراه العملاء قبل النشر',
      <button key="p" type="button" className={iconBtn} disabled={busy} onClick={() => void previewDraft()}>
        <Eye className="w-3.5 h-3.5" />
        معاينة
      </button>,
      <span key="a" className="inline-flex gap-1">
        <button type="button" className={publishBtn} disabled={busy} onClick={() => setAsking({ kind: 'publish' })}>
          <Send className="w-3.5 h-3.5" />
          نشر
        </button>
        <button type="button" className={iconBtn} disabled={busy} onClick={() => setAsking({ kind: 'discard' })}>
          <Trash2 className="w-3.5 h-3.5" />
          حذف
        </button>
      </span>,
    ]);

  // A long history pages by 10 rows (owner, 2026-12-09), the new design waiting on the first page.
  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
  const at = Math.min(page, pages);
  const shown = rows.slice((at - 1) * PER_PAGE, at * PER_PAGE);

  return (
    <Card icon={History} title="سجل التعديلات" description="كل تصميم للمتجر وتاريخه. التصميم الجديد ينتظر موافقتك في أول الجدول، وأي نسخة تُعاين قبل الرجوع إليها.">
      {list === null && failed ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs text-rose-700">تعذّر تحميل سجل التعديلات. {failed}</p>
          <button type="button" onClick={() => void reload()} className="motion-micro text-xs font-bold text-[var(--c-brand)] cursor-pointer">
            حاول مرة أخرى
          </button>
        </div>
      ) : list === null ? (
        <div className="flex justify-center py-3">
          <DotsSpinner />
        </div>
      ) : rows.length === 0 ? (
        <p className="text-xs text-[var(--c-text-2)]">لم يتغير تصميم المتجر بعد. يظهر هنا كل تغيير بتاريخه.</p>
      ) : (
        <>
          {d && <StatusNote tone="waiting" text="يوجد تصميم جديد ينتظر موافقتك. العملاء يرون التصميم الحالي حتى تنشره." />}
          <DetailsTable headers={['التاريخ', 'التغيير', 'التصميم', 'معاينة', 'الإجراء']} rows={shown} />
          {pages > 1 && <TablePagination page={at} totalPages={pages} onPage={setPage} shown={shown.length} total={rows.length} noun="تصميم" />}
        </>
      )}
      {state.hasLive && (
        <button type="button" className={iconBtn} disabled={busy} onClick={() => setAsking({ kind: 'reset' })}>
          <Store className="w-3.5 h-3.5" />
          الرجوع إلى التصميم الأصلي
        </button>
      )}
      <ConfirmDialog
        open={asking !== null}
        title={asking ? ASK[asking.kind].title : ''}
        description={asking ? askText(asking) : ''}
        confirmLabel={asking ? ASK[asking.kind].label : ''}
        destructive={asking ? ASK[asking.kind].destructive : false}
        doneMessage={false}
        onConfirm={() => asking && void run(asking)}
        onCancel={() => setAsking(null)}
      />
    </Card>
  );
}
