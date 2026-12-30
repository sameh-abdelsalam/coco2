import { Fragment, useState } from 'react';
import { MessageSquareReply } from 'lucide-react';
import { cn } from 'cn';
import { DataTableToolbar } from '@/components/data-table/data-table-toolbar';
import { EmptyTableRow } from '@/components/data-table/empty-table-row';
import { ConfirmDialog } from '@/components/data-table/dialogs';
import { TABLE_CARD } from '@/components/data-table/table-card';
import { DataTable, AccordionFields, AccordionRow, useRowAccordion } from '@/components/data-table';
import { AccordionCell, DETAILS_ROW, rowClass } from '@/components/common/ModulePage';
import { StatusTabs } from '@/components/common/status-tabs';
import { TablePagination } from '@/components/common/table-pagination';
import { Chips, textareaCls } from '@/components/common/form';
import { formatCairoTime } from '@/lib/order-dates';
import { notify } from '@/lib/notify';
import { designApi, type DesignRequestRow } from './api';
import { ONE_LINE_ROW, OpenLink, RowAction, shortStoreName, storeUrl } from './cells';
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

  const acc = useRowAccordion<'store' | 'request' | 'images' | 'reply'>();
  const rows = data?.data ?? [];
  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / (data?.pageSize ?? 30)));

  return (
    <div className="space-y-3">
      <DataTableToolbar search={q} onSearchChange={(v) => (setQ(v), setPage(1))} searchPlaceholder="ابحث باسم المتجر أو رابطه" />
      <StatusTabs tabs={TABS.map((t) => ({ ...t, count: data?.counts[t.id] ?? 0 }))} value={tab} onChange={(t) => (setTab(t), setPage(1))} />
      <div className={TABLE_CARD}>
        <DataTable className="even-cols w-full text-center table-auto border-collapse">
          <thead>
            <tr className={cn(ONE_LINE_ROW, 'bg-[var(--c-brand-soft)] border-b border-[var(--c-line-strong)] text-[var(--c-text)] text-xs font-medium')}>
              {['المتجر', 'الطلب', 'الصور', 'الحالة', 'التاريخ', 'إجراءات'].map((h) => (
                <th key={h} className="py-3 px-1.5 text-center font-medium leading-tight">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--c-line)] text-xs">
            {!data || rows.length === 0 ? (
              <EmptyTableRow
                colSpan={6}
                loading={!data && !failed}
                failed={failed}
                onRetry={reload}
                filtered={!!q || tab !== 'all'}
                empty="لا توجد طلبات تصميم بعد."
                noMatch="لا توجد طلبات مطابقة."
              />
            ) : (
              rows.map((r) => (
                <Fragment key={r.id}>
                  <tr className={cn(rowClass(false, acc.isOpen(r.id), ''), ONE_LINE_ROW)}>
                    <td className="py-2.5 px-1.5">
                      <AccordionCell open={acc.isOpen(r.id, 'store')} onClick={() => acc.toggle(r.id, 'store')} title="بيانات المتجر">
                        <span className="font-medium text-[var(--c-text)]">{shortStoreName(r.storeName)}</span>
                      </AccordionCell>
                      <OpenLink href={storeUrl(r.storeSlug)} label={`فتح متجر ${r.storeName}`} />
                    </td>
                    <td className="py-2.5 px-1.5">
                      <AccordionCell open={acc.isOpen(r.id, 'request')} onClick={() => acc.toggle(r.id, 'request')} title="المتجر المطلوب تقليده والملاحظات">
                        عرض الطلب
                      </AccordionCell>
                    </td>
                    <td className="py-2.5 px-1.5">
                      {r.images.length ? (
                        <AccordionCell open={acc.isOpen(r.id, 'images')} onClick={() => acc.toggle(r.id, 'images')} title="صور الطلب">
                          <span className="tabular-nums">{r.images.length}</span>
                        </AccordionCell>
                      ) : (
                        <span className="text-[var(--c-muted)]">لا يوجد</span>
                      )}
                    </td>
                    <td className="py-2.5 px-1.5">
                      <AccordionCell open={acc.isOpen(r.id, 'reply')} onClick={() => acc.toggle(r.id, 'reply')} title="الرد على المتجر">
                        <span className={cn('inline-block whitespace-nowrap px-2 py-0.5 rounded-control text-[11px] font-medium', STATUS[r.status].cls)}>
                          {STATUS[r.status].label}
                        </span>
                      </AccordionCell>
                    </td>
                    <td className="py-2.5 px-1.5 tabular-nums">{formatCairoTime(r.createdAt, { dateStyle: 'medium' })}</td>
                    <td className="py-2.5 px-1.5">
                      <RowAction
                        icon={MessageSquareReply}
                        label="الحالة والرد"
                        store={r.storeName}
                        tone="brand"
                        onClick={() => (setStatus(r.status === 'new' ? 'in_progress' : r.status), setReply(r.reply), setEditing(r))}
                      />
                    </td>
                  </tr>
                  <AccordionRow open={acc.isOpen(r.id)} colSpan={6} className={DETAILS_ROW}>
                    <div className="w-0 min-w-full">
                      {acc.isOpen(r.id, 'store') && (
                        <AccordionFields
                          fields={[
                            { label: 'اسم المتجر', value: r.storeName },
                            { label: 'الرابط', value: r.storeSlug, ltr: true },
                            { label: 'وقت الطلب', value: formatCairoTime(r.createdAt) },
                          ]}
                        />
                      )}
                      {acc.isOpen(r.id, 'request') && (
                        <AccordionFields
                          fields={[
                            {
                              label: 'المتجر المطلوب تقليده',
                              value: (
                                <OpenLink href={r.link} label="فتح المتجر المطلوب تقليده">
                                  <span dir="ltr" className="break-all">
                                    {r.link}
                                  </span>
                                </OpenLink>
                              ),
                            },
                            { label: 'الملاحظات', value: r.notes && <span className="whitespace-pre-line">{r.notes}</span> },
                          ]}
                        />
                      )}
                      {acc.isOpen(r.id, 'images') && (
                        <div className="flex flex-wrap justify-center gap-2">
                          {r.images.map((src, i) => (
                            <a key={src} href={src} target="_blank" rel="noreferrer">
                              <img src={src} alt={`صورة ${i + 1}`} className="w-20 h-20 object-cover rounded-control border border-[var(--c-line)]" />
                            </a>
                          ))}
                        </div>
                      )}
                      {acc.isOpen(r.id, 'reply') && (
                        <AccordionFields
                          fields={[
                            { label: 'الحالة', value: STATUS[r.status].label },
                            { label: 'الرد الظاهر للمتجر', value: r.reply && <span className="whitespace-pre-line">{r.reply}</span> },
                          ]}
                        />
                      )}
                    </div>
                  </AccordionRow>
                </Fragment>
              ))
            )}
          </tbody>
        </DataTable>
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
