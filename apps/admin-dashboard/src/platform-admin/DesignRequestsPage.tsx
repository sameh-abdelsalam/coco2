import { useState } from 'react';
import { ExternalLink, MessageSquareReply } from 'lucide-react';
import { cn } from 'cn';
import { DataTableToolbar } from '@/components/data-table/data-table-toolbar';
import { EmptyTableRow } from '@/components/data-table/empty-table-row';
import { ConfirmDialog } from '@/components/data-table/dialogs';
import { TABLE_CARD } from '@/components/data-table/table-card';
import { StatusTabs } from '@/components/common/status-tabs';
import { TablePagination } from '@/components/common/table-pagination';
import { Chips, textareaCls } from '@/components/common/form';
import { formatCairoTime } from '@/lib/order-dates';
import { notify } from '@/lib/notify';
import { designApi, type DesignRequestRow } from './api';
import { useList } from './use-list';

type Tab = 'all' | 'new' | 'in_progress' | 'done';
const TABS: { id: Tab; label: string }[] = [
  { id: 'all', label: 'الكل' },
  { id: 'new', label: 'جديدة' },
  { id: 'in_progress', label: 'قيد التنفيذ' },
  { id: 'done', label: 'منتهية' },
];

const STATUS: Record<DesignRequestRow['status'], { label: string; cls: string }> = {
  new: { label: 'جديد', cls: 'bg-amber-50 text-amber-800' },
  in_progress: { label: 'قيد التنفيذ', cls: 'bg-[var(--c-brand-soft)] text-[var(--c-brand)]' },
  done: { label: 'تم التنفيذ', cls: 'bg-[var(--c-brand-soft)] text-[var(--c-brand)]' },
  rejected: { label: 'تعذر التنفيذ', cls: 'bg-rose-50 text-rose-700' },
};

/** «تصميم متجرك» requests from subscribed stores: the link, screenshots, notes; set status and reply. */
export function DesignRequestsPage() {
  const [tab, setTab] = useState<Tab>('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const { data, failed, reload } = useList(designApi.list, tab, q, page);
  const [editing, setEditing] = useState<DesignRequestRow | null>(null);
  const [status, setStatus] = useState<DesignRequestRow['status']>('in_progress');
  const [reply, setReply] = useState('');

  const save = async () => {
    if (!editing) return;
    const r = editing;
    try {
      await designApi.answer(r.storeId, r.id, status, reply.trim());
      setEditing(null);
      notify.success('تم حفظ الرد', { description: r.storeName });
      reload();
    } catch (e) {
      notify.error('تعذر الحفظ', { description: e instanceof Error ? e.message : '' });
    }
  };

  const rows = data?.data ?? [];
  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / (data?.pageSize ?? 30)));

  return (
    <div className="space-y-3">
      <DataTableToolbar search={q} onSearchChange={(v) => (setQ(v), setPage(1))} searchPlaceholder="ابحث باسم المتجر أو رابطه" />
      <StatusTabs tabs={TABS.map((t) => ({ ...t, count: data?.counts[t.id] ?? 0 }))} value={tab} onChange={(t) => (setTab(t), setPage(1))} />
      <div className={TABLE_CARD}>
        <table className="even-cols w-full text-center table-auto border-collapse">
          <thead>
            <tr className="bg-[var(--c-brand-soft)] border-b border-[var(--c-line-strong)] text-[var(--c-text)] text-xs font-medium">
              {['المتجر', 'المتجر المطلوب تقليده', 'الصور', 'الملاحظات', 'الحالة', 'التاريخ', 'إجراءات'].map((h) => (
                <th key={h} className="py-3 px-1.5 text-center font-medium leading-tight">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--c-line)] text-xs">
            {!data || rows.length === 0 ? (
              <EmptyTableRow
                colSpan={7}
                loading={!data && !failed}
                failed={failed}
                filtered={!!q || tab !== 'all'}
                empty="لا توجد طلبات تصميم بعد."
                noMatch="لا توجد طلبات مطابقة."
              />
            ) : (
              rows.map((r) => (
                <tr key={r.id}>
                  <td className="py-2.5 px-1.5">
                    <div className="font-medium">{r.storeName}</div>
                    <a
                      href={`https://${r.storeSlug}.${window.location.host.replace(/^dashboard\./, '')}/`}
                      target="_blank"
                      rel="noreferrer"
                      dir="ltr"
                      className="text-[11px] text-[var(--c-brand)] hover:text-[var(--c-brand)]"
                    >
                      {r.storeSlug}
                    </a>
                  </td>
                  <td className="py-2.5 px-1.5">
                    <a
                      href={r.link}
                      target="_blank"
                      rel="noreferrer"
                      dir="ltr"
                      className="inline-flex items-center gap-1 text-[var(--c-brand)] hover:text-[var(--c-brand)] break-all"
                    >
                      {r.link}
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </td>
                  <td className="py-2.5 px-1.5">
                    <div className="flex flex-wrap justify-center gap-1">
                      {r.images.map((src, i) => (
                        <a key={src} href={src} target="_blank" rel="noreferrer">
                          <img src={src} alt={`صورة ${i + 1}`} className="w-10 h-10 object-cover rounded-control border border-[var(--c-line)]" />
                        </a>
                      ))}
                    </div>
                  </td>
                  <td className="py-2.5 px-1.5 max-w-60 whitespace-pre-line">{r.notes || <span className="text-[var(--c-muted)]">لا يوجد</span>}</td>
                  <td className="py-2.5 px-1.5">
                    <span className={cn('inline-block px-2 py-0.5 rounded-control text-[11px] font-medium', STATUS[r.status].cls)}>{STATUS[r.status].label}</span>
                    {r.reply && <div className="mt-1 text-[11px] text-[var(--c-muted)]">{r.reply}</div>}
                  </td>
                  <td className="py-2.5 px-1.5 tabular-nums">{formatCairoTime(r.createdAt)}</td>
                  <td className="py-2.5 px-1.5">
                    <button
                      type="button"
                      onClick={() => (setStatus(r.status === 'new' ? 'in_progress' : r.status), setReply(r.reply), setEditing(r))}
                      className="motion-micro inline-flex items-center gap-1 px-2 py-1 rounded-control border border-[var(--c-brand)]/40 bg-[var(--c-brand-soft)] text-[var(--c-brand)] text-[11px] cursor-pointer"
                    >
                      <MessageSquareReply className="w-3.5 h-3.5" />
                      الحالة والرد
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        <TablePagination
          page={page}
          totalPages={totalPages}
          onPage={setPage}
          shown={rows.length}
          total={data?.total ?? 0}
          noun="طلب"
          summaryClassName="text-center sm:text-right"
        />
      </div>

      <ConfirmDialog
        open={editing !== null}
        doneMessage={false}
        title={editing ? `طلب تصميم: ${editing.storeName}` : ''}
        confirmLabel="حفظ"
        description={
          <div className="space-y-3 text-right">
            <Chips
              label="حالة الطلب"
              options={(Object.keys(STATUS) as DesignRequestRow['status'][]).map((id) => ({ id, label: STATUS[id].label }))}
              value={status}
              onChange={(id) => setStatus(id as DesignRequestRow['status'])}
            />
            <label className="block space-y-1">
              <span className="block text-xs text-[var(--c-text-2)]">رد يظهر للمتجر (اختياري)</span>
              <textarea value={reply} onChange={(e) => setReply(e.target.value.slice(0, 1000))} rows={3} className={textareaCls} />
            </label>
          </div>
        }
        onConfirm={save}
        onCancel={() => setEditing(null)}
      />
    </div>
  );
}
