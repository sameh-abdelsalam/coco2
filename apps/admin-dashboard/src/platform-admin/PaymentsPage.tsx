import { Fragment, useState } from 'react';
import { DateLines } from '@/components/common/DateLines';
import { cn } from 'cn';
import { DataTableToolbar } from '@/components/data-table/data-table-toolbar';
import { EmptyTableRow } from '@/components/data-table/empty-table-row';
import { TABLE_CARD } from '@/components/data-table/table-card';
import { DataTable, AccordionFields, AccordionRow, useRowAccordion } from '@/components/data-table';
import { AccordionCell, DETAILS_ROW, rowClass } from '@/components/common/ModulePage';
import { StatusTabs } from '@/components/common/status-tabs';
import { TablePagination } from '@/components/common/table-pagination';
import { formatMoney } from '@/lib/money';
import { formatCairoTime } from '@/lib/order-dates';
import { platformApi } from './api';
import { ONE_LINE_ROW, shortStoreName } from './cells';
import { useList } from './use-list';

type Tab = 'all' | 'paid' | 'pending' | 'abandoned' | 'manual';
const TABS: { id: Tab; label: string }[] = [
  { id: 'all', label: 'الكل' },
  { id: 'paid', label: 'مدفوعة' },
  { id: 'manual', label: 'تفعيل يدوي' },
  { id: 'pending', label: 'بانتظار الدفع' },
  { id: 'abandoned', label: 'لم تكتمل' },
];

const STATUS = {
  paid: { label: 'مدفوعة', cls: 'bg-[var(--c-brand-soft)] text-[var(--c-brand)]' },
  manual: { label: 'تفعيل يدوي', cls: 'bg-sky-50 text-sky-800' },
  pending: { label: 'بانتظار الدفع', cls: 'bg-amber-50 text-amber-800' },
  abandoned: { label: 'لم تكتمل', cls: 'bg-[var(--c-surface-2)] text-[var(--c-text-2)]' },
};

/** Ways as the store chose them; a paid row shows the name EasyKash sent instead. */
const WAYS: Record<string, string> = { card: 'بطاقة بنكية', wallet: 'محفظة إلكترونية', applepay: 'Apple Pay', fawry: 'فوري', aman: 'أمان' };

/** Every subscription payment attempt: paid, still payable, or left unpaid. */
export function PaymentsPage() {
  const [tab, setTab] = useState<Tab>('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const { data, failed, reload } = useList(platformApi.payments, tab, q, page);
  const acc = useRowAccordion<'details'>();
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
              {['المتجر', 'المبلغ', 'طريقة التفعيل', 'الحالة', 'التاريخ'].map((h) => (
                <th key={h} className="py-3 px-1.5 text-center font-medium leading-tight">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--c-line)] text-xs">
            {!data || rows.length === 0 ? (
              <EmptyTableRow
                colSpan={5}
                loading={!data && !failed}
                failed={failed}
                onRetry={reload}
                filtered={!!q || tab !== 'all'}
                empty="لا توجد مدفوعات بعد."
                noMatch="لا توجد مدفوعات مطابقة."
              />
            ) : (
              rows.map((p) => (
                <Fragment key={p.id}>
                  <tr className={cn(rowClass(false, acc.isOpen(p.id), ''), ONE_LINE_ROW)}>
                    <td className="py-2.5 px-1.5">
                      <AccordionCell open={acc.isOpen(p.id)} onClick={() => acc.toggle(p.id, 'details')} title="تفاصيل الدفعة">
                        <span className="font-medium text-[var(--c-text)]">{shortStoreName(p.storeName)}</span>
                      </AccordionCell>
                    </td>
                    <td className="py-2.5 px-1.5 tabular-nums">{formatMoney(p.amount)}</td>
                    <td className="py-2.5 px-1.5">{p.method === 'platform' ? 'تفعيل يدوي' : `تفعيل تلقائي${WAYS[p.method] ? ` (${WAYS[p.method]})` : ''}`}</td>
                    <td className="py-2.5 px-1.5">
                      <span className={cn('inline-block whitespace-nowrap px-2 py-0.5 rounded-control text-[11px] font-medium', STATUS[p.status].cls)}>
                        {STATUS[p.status].label}
                      </span>
                    </td>
                    <td className="py-2.5 px-1.5 tabular-nums">
                      <DateLines text={formatCairoTime(p.paidAt ?? p.createdAt)} />
                    </td>
                  </tr>
                  <AccordionRow open={acc.isOpen(p.id)} colSpan={5} className={DETAILS_ROW}>
                    <div className="w-0 min-w-full">
                      <AccordionFields
                        fields={[
                          { label: 'اسم المتجر', value: p.storeName },
                          ...(p.method === 'platform'
                            ? [{ label: 'فُعّل في', value: formatCairoTime(p.createdAt) }]
                            : [
                                { label: 'بدأت في', value: formatCairoTime(p.createdAt) },
                                { label: 'دُفعت في', value: p.paidAt && formatCairoTime(p.paidAt) },
                              ]),
                          { label: 'رقم EasyKash', value: p.easykashRef, ltr: true },
                        ]}
                      />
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
          noun="دفعة"
          summaryClassName="text-center sm:text-right"
        />
      </div>
    </div>
  );
}
