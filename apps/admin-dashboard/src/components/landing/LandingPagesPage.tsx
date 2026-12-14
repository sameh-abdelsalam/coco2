import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, Eye, EyeOff, Pencil, Plus, Send, Trash2, Check } from 'lucide-react';
import { ConfirmDialog, DataTableToolbar, EmptyTableRow, StatusNote, TABLE_CARD, TABLE_PAGE_SIZE } from '@/components/data-table';
import { TablePagination } from '@/components/common/table-pagination';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { useLastSeen } from '@/lib/last-seen';
import { useLiveTick } from '@/lib/live-areas';
import { AiToolsCard } from '@/components/settings/AiToolsCard';
import { fetchSubscription } from '@/lib/api/subscription-api';
import { deleteLandingPage, fetchLandingPages, pageAction, renewPagePreview, type LandingPage, type PageAction } from '@/lib/api/pages-api';
import { errorMessage } from '@/lib/api/client';
import { notify } from '@/lib/notify';
import { cairoFormat } from '@/lib/order-dates';
import { DateLines } from '@/components/common/DateLines';

const timeFmt = cairoFormat({ timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', hour: 'numeric', minute: '2-digit' });
const btn =
  'motion-micro motion-press inline-flex items-center justify-center w-8 h-8 rounded-icon border border-[var(--c-line)] bg-[var(--c-surface)] text-[var(--c-text)] cursor-pointer disabled:opacity-50';

const DONE: Record<PageAction, string> = { publish: 'نُشرت الصفحة', discard: 'حُذفت المسودة', rollback: 'عادت الصفحة إلى نسختها السابقة', hide: 'أُخفيت الصفحة', show: 'ظهرت الصفحة' };

const stateOf = (p: LandingPage) => (!p.published ? (p.hasDraft ? 'لم تُنشر بعد' : 'مخفية') : p.hasDraft ? 'منشورة، وفيها تعديل لم يُنشر' : 'منشورة');

/**
 * Landing pages (owner 2026-12-08): one page per product or campaign at <store>/<slug>, designed
 * by any AI tool (or written here), with the order form inside. Every save is a draft seen through
 * its preview link before it is published.
 */
export function LandingPagesPage() {
  const navigate = useNavigate();
  const [again, setAgain] = useState(0);
  const pages = useLastSeen('landing-pages', fetchLandingPages, again + useLiveTick('pages'));
  const subscription = useLastSeen('subscription', fetchSubscription, useLiveTick('subscription'));
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [deleting, setDeleting] = useState<LandingPage | null>(null);
  const [busy, setBusy] = useState('');
  const { copy, isCopied } = useCopyToClipboard();

  const list = (pages.data ?? []).filter((p) => !search || p.title.includes(search) || p.slug.includes(search.toLowerCase()));
  const totalPages = Math.max(1, Math.ceil(list.length / TABLE_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const rows = list.slice((safePage - 1) * TABLE_PAGE_SIZE, safePage * TABLE_PAGE_SIZE);

  const act = async (p: LandingPage, a: PageAction) => {
    setBusy(p.id);
    try {
      await pageAction(p.id, a);
      notify.success(DONE[a], { description: p.title });
    } catch (e) {
      notify.error('تعذّر تنفيذ الإجراء', { description: errorMessage(e) });
    } finally {
      setBusy('');
      setAgain((n) => n + 1);
    }
  };

  const preview = async (p: LandingPage) => {
    // Opened inside the click, so the browser does not block it; the address comes after.
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    try {
      const url = await renewPagePreview(p.id);
      if (tab) tab.location.assign(url);
      else window.open(url, '_blank', 'noopener');
    } catch (e) {
      tab?.close();
      notify.error('تعذّر تجهيز رابط المعاينة', { description: errorMessage(e) });
    }
  };

  return (
    <div className="space-y-3 pb-4 w-full max-w-full">
      <DataTableToolbar
        search={search}
        onSearchChange={(v) => (setSearch(v), setPage(1))}
        searchPlaceholder="ابحث بعنوان الصفحة أو رابطها..."
        primaryAction={{ label: 'صفحة جديدة', icon: Plus, onClick: () => navigate('/landing/new') }}
      />

      <div className={TABLE_CARD}>
        <table className="even-cols w-full text-center table-auto border-collapse">
          <thead>
            <tr className="bg-[var(--c-brand-soft)] border-b border-[var(--c-line-strong)] text-[var(--c-text)] text-xs font-bold">
              {['الصفحة', 'الرابط', 'الحالة', 'آخر تعديل', 'إجراءات'].map((h) => (
                <th key={h} className="py-3 px-1.5 text-center font-bold leading-tight">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--c-line)] text-xs">
            {list.length === 0 ? (
              <EmptyTableRow
                colSpan={5}
                filtered={!!search}
                loading={pages.data === null && pages.loading}
                failed={pages.data === null && !!pages.error}
                empty="لا توجد صفحات هبوط بعد. أضف صفحة، أو اطلب من أداة الذكاء الاصطناعي تصميمها."
                noMatch="لا توجد صفحة بهذا الاسم."
              />
            ) : (
              rows.map((p) => (
                <tr key={p.id}>
                  <td className="py-2 px-1.5">{p.title}</td>
                  <td className="py-2 px-1.5">
                    <button type="button" onClick={() => copy(p.url, p.id)} className="inline-flex items-center gap-1 text-[var(--c-brand)] cursor-pointer" dir="ltr">
                      {isCopied(p.id) ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}/{p.slug}
                    </button>
                  </td>
                  <td className="py-2 px-1.5">{stateOf(p)}</td>
                  <td className="py-2 px-1.5">
                    <DateLines text={timeFmt.format(new Date(p.updatedAt))} />
                  </td>
                  <td className="py-2 px-1.5">
                    <div className="flex items-center justify-center gap-1">
                      {p.hasDraft && (
                        <>
                          <button type="button" className={btn} title="معاينة" aria-label={`معاينة ${p.title}`} onClick={() => void preview(p)}>
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" className={btn} title="نشر" aria-label={`نشر ${p.title}`} disabled={busy === p.id} onClick={() => void act(p, 'publish')}>
                            <Send className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      {p.hasLive && (
                        <button
                          type="button"
                          className={btn}
                          title={p.published ? 'إخفاء' : 'إظهار'}
                          aria-label={`${p.published ? 'إخفاء' : 'إظهار'} ${p.title}`}
                          disabled={busy === p.id}
                          onClick={() => void act(p, p.published ? 'hide' : 'show')}
                        >
                          {p.published ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      )}
                      <button type="button" className={btn} title="تعديل" aria-label={`تعديل ${p.title}`} onClick={() => navigate(`/landing/${p.id}/edit`)}>
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" className={btn} title="حذف" aria-label={`حذف ${p.title}`} onClick={() => setDeleting(p)}>
                        <Trash2 className="w-3.5 h-3.5 text-rose-700" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {list.length > TABLE_PAGE_SIZE && <TablePagination page={safePage} totalPages={totalPages} onPage={setPage} shown={rows.length} total={list.length} noun="صفحة" />}
      <StatusNote tone="info" text="لا يرى العملاء أي صفحة أو تعديل قبل نشره. المعاينة تفتح الصفحة كما ستظهر." />
      <AiToolsCard subscribed={!!subscription.data?.active} />

      <ConfirmDialog
        open={deleting !== null}
        destructive
        title={`حذف الصفحة ${deleting?.title ?? ''}`}
        description="تُحذف الصفحة ورابطها نهائيًا، ولن يفتحها العملاء. لا يمكن التراجع عن هذا الإجراء."
        confirmLabel="حذف الصفحة"
        doneMessage={false}
        onConfirm={() => {
          const p = deleting;
          setDeleting(null);
          if (p)
            void deleteLandingPage(p.id).then(
              () => (notify.success('حُذفت الصفحة', { description: p.title }), setAgain((n) => n + 1)),
              (e) => notify.error('تعذّر حذف الصفحة', { description: errorMessage(e) }),
            );
        }}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
