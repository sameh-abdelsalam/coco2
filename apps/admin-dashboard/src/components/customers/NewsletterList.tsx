import { canEdit } from '@/lib/permissions';
import { useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { DataTable, ConfirmDialog, DataTableToolbar, EmptyTableRow, StatusNote, TABLE_CARD, TABLE_PAGE_SIZE, exportToCsv } from '@/components/data-table';
import { TablePagination } from '@/components/common/table-pagination';
import { useLastSeen } from '@/lib/last-seen';
import { deleteSubscriber, fetchSubscribers, type Subscriber } from '@/lib/api/newsletter-api';
import { errorMessage } from '@/lib/api/client';
import { notify } from '@/lib/notify';

const PAGE_SIZE = TABLE_PAGE_SIZE;
const dateFmt = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', year: 'numeric' });
const subscribedOn = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '-' : dateFmt.format(d);
};
const btn =
  'motion-micro motion-press inline-flex items-center justify-center w-8 h-8 rounded-icon border border-[var(--c-line)] bg-[var(--c-surface)] text-[var(--c-text)] cursor-pointer';
const COLUMNS = [
  { header: 'البريد الإلكتروني', value: (s: Subscriber) => s.email },
  { header: 'الموبايل', value: (s: Subscriber) => s.phone },
  { header: 'مكان الاشتراك', value: (s: Subscriber) => s.source },
  { header: 'تاريخ الاشتراك', value: (s: Subscriber) => subscribedOn(s.createdAt) },
];

/**
 * Customers > النشرة البريدية (owner 2026-12-10): the emails visitors left through the store
 * design's newsletter block (data-coco-newsletter), newest first, to export or delete.
 */
export function NewsletterList() {
  const [again, setAgain] = useState(0);
  const subscribers = useLastSeen('newsletter', fetchSubscribers, { areas: ['customers'], again });
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [deleting, setDeleting] = useState<Subscriber | null>(null);

  const q = search.trim().toLowerCase();
  const all = (subscribers.data ?? []).filter((s) => !q || s.email.toLowerCase().includes(q) || s.phone.includes(q));
  const totalPages = Math.max(1, Math.ceil(all.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const rows = all.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="space-y-3 pb-4 w-full max-w-full">
      <DataTableToolbar
        search={search}
        onSearchChange={(v) => (setSearch(v), setPage(1))}
        searchPlaceholder="ابحث بالبريد أو الموبايل..."
        primaryAction={{ label: q ? `تصدير نتائج البحث (${all.length})` : 'تصدير الكل', icon: Download, onClick: () => void exportToCsv(all, COLUMNS, 'newsletter') }}
      />

      <div className={TABLE_CARD}>
        <DataTable className="even-cols w-full text-center table-auto border-collapse">
          <thead>
            <tr className="bg-[var(--c-brand-soft)] border-b border-[var(--c-line-strong)] text-[var(--c-text)] text-xs font-bold">
              {['البريد الإلكتروني', 'الموبايل', 'مكان الاشتراك', 'تاريخ الاشتراك', 'إجراءات'].map((h) => (
                <th key={h} className="py-3 px-1.5 text-center font-bold leading-tight">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--c-line)] text-xs">
            {rows.length === 0 ? (
              <EmptyTableRow
                colSpan={5}
                filtered={!!q}
                loading={subscribers.data === null && subscribers.loading}
                failed={subscribers.data === null && !!subscribers.error}
                empty="لا يوجد مشتركون بعد. أضف خانة الاشتراك إلى تصميم المتجر ليشترك الزوار."
                noMatch="لا يوجد مشترك بهذا البريد أو الرقم."
              />
            ) : (
              rows.map((s) => (
                <tr key={s.id}>
                  <td className="py-2 px-1.5" dir="ltr">
                    {s.email}
                  </td>
                  <td className="py-2 px-1.5" dir="ltr">
                    {s.phone || '-'}
                  </td>
                  <td className="py-2 px-1.5" dir="ltr">
                    {s.source || '-'}
                  </td>
                  <td className="py-2 px-1.5">{subscribedOn(s.createdAt)}</td>
                  <td className="py-2 px-1.5">
                    {canEdit('customers') ? (
                      <button type="button" className={btn} title="حذف" aria-label={`حذف ${s.email}`} onClick={() => setDeleting(s)}>
                        <Trash2 className="w-3.5 h-3.5 text-rose-700" />
                      </button>
                    ) : (
                      '-'
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </DataTable>
      </div>

      {all.length > PAGE_SIZE && <TablePagination page={safePage} totalPages={totalPages} onPage={setPage} shown={rows.length} total={all.length} noun="مشترك" />}

      <StatusNote tone="info" text="يظهر هنا كل من اشترك من خانة النشرة البريدية في تصميم المتجر. اطلب من أداة الذكاء الاصطناعي إضافتها إن لم تكن في التصميم." />

      <ConfirmDialog
        open={deleting !== null}
        destructive
        title={`حذف ${deleting?.email ?? ''}`}
        description="يُحذف المشترك من النشرة البريدية نهائيًا. لا يمكن التراجع عن هذا الإجراء."
        confirmLabel="حذف المشترك"
        doneMessage={false}
        onConfirm={() => {
          const s = deleting;
          setDeleting(null);
          if (s)
            void deleteSubscriber(s.id).then(
              () => (notify.success('حُذف المشترك', { description: s.email }), setAgain((n) => n + 1)),
              (e) => notify.error('تعذّر حذف المشترك', { description: errorMessage(e) }),
            );
        }}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
