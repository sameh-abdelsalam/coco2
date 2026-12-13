import { TABLE_PAGE_SIZE } from '@/components/data-table';
import { useCallback, useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import { RefreshCw, ScrollText } from 'lucide-react';
import { Card, CardTable } from '@/components/ui/card';
import { TablePagination } from '@/components/common/ModulePage';
import { DotsSpinner } from '@/components/ui/dots-spinner';
import { errorMessage } from '@/lib/api/client';
import { loadAudit, REASON_LABELS, RESULT_LABELS, type AuditEntry, type AuditPage } from '@/lib/api/manager-auth-api';
import { notify } from '@/lib/notify';

const PAGE_SIZE = TABLE_PAGE_SIZE;
/** The last page read, kept for the session so the log opens full instead of empty (owner, 2026-11-29). */
let lastAudit: AuditPage | null = null;

const RESULT_TONE: Record<AuditEntry['result'], string> = {
  accepted: 'text-[var(--c-brand)]',
  rejected: 'text-rose-600',
  locked: 'text-amber-600',
};

/** The owner's log of every approval attempt: who asked, for what, the result and the manager. */
export function AuditLogCard({ refreshKey }: { refreshKey: number }) {
  const [page, setPage] = useState(() => lastAudit?.page ?? 1);
  const [data, setData] = useState<AuditPage | null>(lastAudit);
  const [loading, setLoading] = useState(false);
  // Only the newest read may show: an older page that answers late must not replace it.
  const seq = useRef(0);

  const load = useCallback(async (p: number) => {
    const mine = ++seq.current;
    setLoading(true);
    try {
      const res = await loadAudit(p, PAGE_SIZE);
      if (mine !== seq.current) return;
      lastAudit = res;
      setData(res);
    } catch (e) {
      if (mine === seq.current) notify.error('تعذّر تحميل سجل الموافقات', { description: errorMessage(e) });
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(page);
  }, [load, page, refreshKey]);

  const rows = data?.data ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <Card
      icon={ScrollText}
      title="سجل الموافقات"
      description="سطر لكل طلب موافقة: الموظف والإجراء والنتيجة والمدير الذي وافق. لا يُحفظ الكود نفسه."
      aside={
        <button
          type="button"
          onClick={() => void load(page)}
          disabled={loading}
          aria-label="تحديث السجل"
          className="motion-micro motion-press w-8 h-8 shrink-0 inline-flex items-center justify-center rounded-icon border border-[var(--c-line-strong)] bg-[var(--c-surface)] text-[var(--c-text-2)] hover:bg-[var(--c-brand-soft)] cursor-pointer"
        >
          {loading ? <DotsSpinner /> : <RefreshCw className="w-4 h-4" />}
        </button>
      }
    >
      <CardTable>
        <table className="table-auto w-full text-xs text-center">
          <thead className="bg-[var(--c-brand-soft)] border-b border-[var(--c-line)] text-[var(--c-text-2)]">
            <tr>
              <th className="px-2 py-2.5 font-bold">الوقت</th>
              <th className="px-2 py-2.5 font-bold">الموظف</th>
              <th className="px-2 py-2.5 font-bold">الإجراء</th>
              <th className="px-2 py-2.5 font-bold">رقم السجل</th>
              <th className="px-2 py-2.5 font-bold">النتيجة</th>
              <th className="px-2 py-2.5 font-bold">المدير</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--c-line)] text-[var(--c-text)]">
            {rows.map((e) => (
              <tr key={e.id} className="motion-row">
                <td className="px-2 py-2.5 whitespace-nowrap" dir="ltr">
                  {format(new Date(e.createdAt), 'yyyy/MM/dd HH:mm')}
                </td>
                <td className="px-2 py-2.5">{e.actorName || '-'}</td>
                <td className="px-2 py-2.5">{e.actionLabel || e.action}</td>
                <td className="px-2 py-2.5 font-mono text-[11px] text-[var(--c-text-2)] break-all" dir="ltr">
                  {e.entityId ? e.entityId.slice(0, 8) : '-'}
                </td>
                <td className="px-2 py-2.5">
                  <span className={`font-bold ${RESULT_TONE[e.result]}`}>{RESULT_LABELS[e.result]}</span>
                  {REASON_LABELS[e.reason] && <span className="block text-[11px] text-[var(--c-muted)]">{REASON_LABELS[e.reason]}</span>}
                </td>
                <td className="px-2 py-2.5">{e.managerName || '-'}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={6} className="px-2 py-6 text-[var(--c-muted)]">
                  {loading ? 'جارٍ التحميل.' : 'لا توجد طلبات موافقة بعد.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <TablePagination page={page} totalPages={totalPages} onPage={setPage} shown={rows.length} total={total} noun="طلب موافقة" />
      </CardTable>
    </Card>
  );
}
