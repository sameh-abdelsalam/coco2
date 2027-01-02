import { canEdit } from '@/lib/permissions';
import { todayISO } from '@/lib/order-dates';
import { ReturnsTabs } from '@/components/returns/ReturnsTabs';
import { Card } from '@/components/ui/card';
import { RecordNo, OrderLink } from '@/components/data-table/record-no';
import { DataTable, EmptyTableRow } from '@/components/data-table';
import { AttentionStrip } from '@/components/data-table/attention-strip';
import { ATTENTION_LABEL, ATTENTION_TAB, openedOnAttention } from '@/lib/attention';
import { urlSearch } from '@/lib/record-numbers';
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, Layers, PackageX, Pencil, Plus, Trash2 } from 'lucide-react';
import { cn } from 'cn';
import {
  AccordionFields,
  ConfirmDialog,
  DataTableToolbar,
  FloatingActionBar,
  SelectionCheckbox,
  StatusChanger,
  exportToCsv,
  selectedRowClass,
  useActiveFilters,
  useRowSelection,
  type CsvColumn,
  type TableAction,
  useRowAccordion,
  AccordionRow,
  TABLE_CARD,
  TABLE_PAGE_SIZE,
} from '@/components/data-table';
import { AccordionCell, DETAILS_ROW, FiltersCard, Stat, StatusTabs, TablePagination, rowClass } from '@/components/common/ModulePage';
import { useCollection } from '@/lib/collection';
import {
  DAMAGE_SOURCES,
  DAMAGE_STATUSES,
  cachedDamagedPage,
  damageLoss,
  damagedChanged,
  damagedListQuery,
  damagedStore,
  deleteDamaged,
  fetchDamagedPage,
  setDamageStatus,
  type DamageStatus,
  type DamagedItem,
  type DamagedPage,
} from '@/lib/damaged-store';
import { useServerPage, type ServerList } from '@/hooks/use-server-page';
import { reportFailure } from '@/lib/api/records';
import { formatMoney as money } from '@/lib/money';
import { notify } from '@/lib/notify';
import { errorMessage } from '@/lib/api/client';
import { leavingProps } from '@/lib/collection';

const PAGE_SIZE = TABLE_PAGE_SIZE;
const statusOf = (id: DamageStatus) =>
  DAMAGE_STATUSES.find((s) => s.id === id) ?? { id, label: 'حالة غير معروفة', color: 'text-[var(--c-text-2)]', solid: 'bg-[var(--c-line-strong)]' };
const sourceLabel = (id: string) => DAMAGE_SOURCES.find((s) => s.id === id)?.label ?? 'مصدر غير معروف';
const dateLabel = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('ar-EG-u-nu-latn', { day: '2-digit', month: '2-digit', year: 'numeric' });

const DAMAGED_LIST: ServerList<DamagedItem, DamagedPage> = {
  store: damagedStore,
  fetchPage: fetchDamagedPage,
  cached: cachedDamagedPage,
  changed: damagedChanged,
  areas: ['damaged'],
  errorTitle: 'تعذّر تحميل التوالف',
};

type Panel = 'loss' | 'status';

export const DamagedManagementPage: React.FC = () => {
  const navigate = useNavigate();
  const [items] = useCollection(damagedStore);

  // A number opened from elsewhere (?q=CU-1001) fills the search (unified numbering).
  const [searchQuery, setSearchQuery] = useState(urlSearch);
  const [sourceFilter, setSourceFilter] = useState('all');
  // The sidebar counter opens the attention tab (?tab=attention).
  const [activeTab, setActiveTab] = useState(() => (openedOnAttention() ? ATTENTION_TAB : 'all'));
  const { open: expanded, isOpen, toggle } = useRowAccordion<Panel>();
  const [deleting, setDeleting] = useState<DamagedItem | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  const { activeCount, hasActive } = useActiveFilters([
    { key: 'tab', value: activeTab, defaultValue: 'all' },
    { key: 'source', value: sourceFilter, defaultValue: 'all' },
    { key: 'search', value: searchQuery, defaultValue: '' },
  ]);
  const reset = () => {
    setSearchQuery('');
    setSourceFilter('all');
    setActiveTab('all');
  };

  // The server filters, counts, sums and pages the pieces (plan PLAN_server_calculations, phase 4);
  // the page number belongs to one set of filters, so changing a filter goes back to page 1.
  const filters = { tab: activeTab, source: sourceFilter, search: searchQuery };
  const filterKey = damagedListQuery(filters, 1, PAGE_SIZE);
  const [pageState, setPageState] = useState({ key: filterKey, page: 1 });
  const currentPage = pageState.key === filterKey ? pageState.page : 1;
  const setPage = (page: number) => setPageState({ key: filterKey, page });
  const list = useServerPage(DAMAGED_LIST, damagedListQuery(filters, currentPage, PAGE_SIZE), searchQuery);
  const pageRows = list.rows;
  const totalPages = Math.max(1, Math.ceil(list.total / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  // Deletes can leave the page past the end: the server answers that page empty, so go back to the
  // last page that has rows instead of showing an empty table under "page N of N-1".
  useEffect(() => {
    if (list.page && currentPage > totalPages) setPageState({ key: filterKey, page: totalPages });
  }, [list.page, currentPage, totalPages, filterKey]);
  // A selection may span pages (the rows stay in the cache) and is cleared when the filters change.
  const selection = useRowSelection({ pageRows, availableRows: items, getId: (d: DamagedItem) => d.id });
  const clearSelection = selection.clear;
  useEffect(() => clearSelection(), [filterKey, clearSelection]);

  // Sums over the filtered pieces, from the server.
  const sums = list.page?.summary;
  const totalLoss = sums?.loss ?? 0;
  const pieces = sums?.pieces ?? 0;

  const csv: CsvColumn<DamagedItem>[] = [
    { header: 'المنتج', value: (d) => d.productName },
    { header: 'المتغير', value: (d) => d.variant ?? '' },
    { header: 'الكمية', value: (d) => d.quantity },
    { header: 'تكلفة القطعة', value: (d) => d.unitCost },
    { header: 'الخسارة', value: (d) => damageLoss(d) },
    { header: 'المصدر', value: (d) => sourceLabel(d.source) },
    { header: 'رقم الطلب', value: (d) => d.orderNumber ?? '' },
    { header: 'السبب', value: (d) => d.reason ?? '' },
    { header: 'الحالة', value: (d) => statusOf(d.status).label },
    { header: 'التاريخ', value: (d) => d.date },
  ];
  const stamp = () => todayISO();
  // A delete says it is done only after the server deleted (the dialog's own message came first).
  const removeRecords = (ids: string[], done: string) =>
    void deleteDamaged(ids).then((error) => {
      if (error) return reportFailure(error);
      notify.success(done);
    });
  const selectionActions: TableAction[] = [
    { id: 'export', label: 'تصدير المحدد', icon: Download, variant: 'primary', onRun: () => exportToCsv(selection.selectedRows, csv, `damaged-selected-${stamp()}`) },
    { id: 'delete', hidden: !canEdit('damaged'), label: 'حذف', icon: Trash2, variant: 'destructive', onRun: () => setConfirmBulkDelete(true) },
  ];
  const filterActions: TableAction[] = [
    {
      id: 'export-filtered',
      label: `تصدير كل النتائج (${list.total})`,
      icon: Download,
      onRun: async () => {
        const all: DamagedItem[] = [];
        try {
          for (let page = 1; ; page++) {
            const res = await fetchDamagedPage(damagedListQuery(filters, page, 200));
            all.push(...res.data);
            if (all.length >= res.total || res.data.length === 0) break;
          }
        } catch (e) {
          // A failed page never exports a partial file as if it were all the results.
          notify.error('تعذّر تصدير التوالف', { description: errorMessage(e) });
          return;
        }
        exportToCsv(all, csv, `damaged-filtered-${stamp()}`);
      },
    },
  ];

  return (
    <div className="space-y-3 pb-4 w-full max-w-full">
      <ReturnsTabs active="damaged" />
      <DataTableToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="ابحث باسم المنتج أو رقم الطلب..."
        primaryAction={canEdit('damaged') ? { label: 'تسجيل تالف', icon: Plus, onClick: () => navigate('/damaged/new') } : undefined}
      />

      <Card icon={PackageX} title="ملخص التوالف" description="قيمة ما تلف من المخزون، وعدد القطع، وما ينتظر قرارًا منك." bodyClassName="p-3 sm:p-4">
        <div className="motion-stagger grid grid-cols-2 lg:grid-cols-4 gap-2">
          <Stat label="إجمالي الخسارة" value={sums ? money(totalLoss) : '-'} tone="text-rose-600" />
          <Stat label="القطع التالفة" value={sums ? pieces : '-'} />
          <Stat label="بانتظار القرار" value={sums ? sums.pending : '-'} tone="text-amber-600" />
          <Stat label="أُصلحت أو عُوّضت" value={sums ? sums.recovered : '-'} tone="text-[var(--c-brand)]" />
        </div>
      </Card>

      <FiltersCard
        title="فلاتر التوالف"
        hint="صفِّ التوالف حسب مصدرها."
        hasActive={hasActive}
        onReset={reset}
        filters={[{ id: 'source', label: 'المصدر', icon: Layers, value: sourceFilter, onChange: setSourceFilter, options: [{ id: 'all', label: 'الكل' }, ...DAMAGE_SOURCES] }]}
      />

      <StatusTabs
        value={activeTab}
        onChange={setActiveTab}
        tabs={[
          { id: 'all', label: 'الكل', count: list.tabCounts.all ?? 0 },
          { id: ATTENTION_TAB, label: ATTENTION_LABEL, count: list.tabCounts[ATTENTION_TAB] ?? 0, attention: true },
          ...DAMAGE_STATUSES.map((s) => ({ id: s.id, label: s.label, count: list.tabCounts[s.id] ?? 0 })),
        ]}
      />

      <div className={TABLE_CARD}>
        <DataTable chosen={selection.count} className="even-cols w-full text-center table-auto border-collapse">
          <thead>
            <tr className="bg-[var(--c-brand-soft)] border-b border-[var(--c-line-strong)] text-[var(--c-text)] text-xs font-bold">
              <th className="py-3 px-1">
                <SelectionCheckbox state={selection.headerState} onChange={selection.togglePage} label="تحديد كل التوالف في هذه الصفحة" />
              </th>
              {['المنتج', 'الكمية', 'الخسارة', 'المصدر', 'الحالة', 'التاريخ', 'إجراءات'].map((h) => (
                <th key={h} className="py-3 px-1.5 font-bold leading-tight">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--c-line)] text-xs">
            {list.loading || pageRows.length === 0 ? (
              <EmptyTableRow
                colSpan={8}
                loading={list.loading}
                failed={list.failed}
                filtered={hasActive}
                empty="لا توجد توالف مسجلة بعد."
                noMatch="لا توجد توالف مطابقة للبحث أو الفلاتر."
              />
            ) : (
              pageRows.map((d) => {
                const st = statusOf(d.status);
                return (
                  <React.Fragment key={d.id}>
                    <tr {...leavingProps(d.id)} aria-selected={selection.isSelected(d.id)} className={rowClass(selection.isSelected(d.id), isOpen(d.id), selectedRowClass)}>
                      <td className="py-3 px-1 align-middle">
                        <SelectionCheckbox state={selection.isSelected(d.id)} onChange={() => selection.toggle(d.id)} label={`تحديد ${d.productName}`} />
                      </td>
                      <td className="py-3 px-1.5 align-middle">
                        <span className="block font-bold text-[var(--c-text)]">{d.productName}</span>
                        <RecordNo number={d.number} />
                        {d.variant && <span className="block text-[10px] text-[var(--c-text-2)] mt-0.5">{d.variant}</span>}
                      </td>
                      <td className="py-3 px-1.5 align-middle font-bold text-[var(--c-text)]">{d.quantity}</td>
                      <td className="py-3 px-1 align-middle whitespace-nowrap">
                        <AccordionCell open={isOpen(d.id, 'loss')} onClick={() => toggle(d.id, 'loss')} title="تفاصيل التالف">
                          {/* A repaired or compensated piece costs the store nothing: say why instead of a bare 0 (H-10). */}
                          {d.status === 'repaired' || d.status === 'claimed' ? (
                            <span className="text-[var(--c-brand)]">لا خسارة ({d.status === 'repaired' ? 'أُصلح' : 'عُوّض'})</span>
                          ) : (
                            <span className={cn('font-bold', damageLoss(d) ? 'text-rose-600' : 'text-[var(--c-text-2)]')}>{money(damageLoss(d))}</span>
                          )}
                        </AccordionCell>
                      </td>
                      <td className="py-3 px-1.5 align-middle text-[var(--c-text)]">
                        {sourceLabel(d.source)}
                        {d.orderNumber && <OrderLink orderNumber={d.orderNumber} className="block mx-auto text-[10px] mt-0.5" />}
                      </td>
                      <td className="py-3 px-1 align-middle">
                        <AccordionCell open={isOpen(d.id, 'status')} onClick={() => toggle(d.id, 'status')} title="تغيير الحالة">
                          <span className={cn('font-bold leading-tight', st.color)}>{st.label}</span>
                        </AccordionCell>
                      </td>
                      <td className="py-3 px-1.5 align-middle text-[var(--c-text-2)] whitespace-nowrap">{dateLabel(d.date)}</td>
                      <td className="py-3 px-2 align-middle whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {canEdit('damaged') && (
                            <button
                              type="button"
                              onClick={() => navigate(`/damaged/${d.id}/edit`)}
                              title="تعديل"
                              aria-label={`تعديل ${d.productName}`}
                              className="motion-micro p-1.5 rounded-icon bg-[var(--c-surface)] text-[var(--c-text)] border border-[var(--c-line-strong)] cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canEdit('damaged') && (
                            <button
                              type="button"
                              onClick={() => setDeleting(d)}
                              title="حذف"
                              aria-label={`حذف ${d.productName}`}
                              className="motion-micro p-1.5 rounded-icon bg-[var(--c-surface)] text-rose-700 border border-rose-300 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    <AccordionRow open={isOpen(d.id)} colSpan={8} className={DETAILS_ROW}>
                      <div className="w-0 min-w-full">
                        {expanded?.panel === 'loss' && (
                          <AccordionFields
                            fields={[
                              { label: 'تكلفة القطعة', value: d.unitCost ? money(d.unitCost) : 'غير محددة: أضف سعر التكلفة في صفحة المنتج' },
                              { label: 'الكمية', value: String(d.quantity) },
                              { label: 'الخسارة', value: money(damageLoss(d)) },
                              { label: 'رقم الطلب', value: d.orderNumber },
                              { label: 'السبب', value: d.reason },
                            ]}
                          />
                        )}
                        {expanded?.panel === 'status' && (
                          <StatusChanger
                            inline
                            title="ماذا حدث للقطع التالفة؟"
                            options={DAMAGE_STATUSES}
                            value={d.status}
                            disabled={!canEdit('damaged')}
                            onChange={(id) => {
                              void setDamageStatus(d.id, id as DamageStatus).then((error) => {
                                if (error) return reportFailure(error);
                                notify.success(`حالة التالف: ${DAMAGE_STATUSES.find((s) => s.id === id)?.label}`, { description: d.productName });
                              });
                            }}
                          />
                        )}
                      </div>
                    </AccordionRow>
                    {activeTab === ATTENTION_TAB && <AttentionStrip reason={d.attentionReason} colSpan={8} />}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </DataTable>
        <TablePagination page={safePage} totalPages={totalPages} onPage={setPage} shown={pageRows.length} total={list.total} noun="تالف" />
      </div>

      <FloatingActionBar
        selectedCount={selection.count}
        onClearSelection={selection.clear}
        onSelectPage={selection.selectPage}
        selectionActions={selectionActions}
        activeFilterCount={activeCount}
        onClearFilters={reset}
        filterActions={filterActions}
        filteredCount={list.total}
      />

      <ConfirmDialog
        open={confirmBulkDelete}
        destructive
        title={`حذف ${selection.count} تالف`}
        description={<>سيتم حذف {selection.count} سجل تالف نهائياً. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel={`حذف ${selection.count} سجل`}
        doneMessage={false}
        onConfirm={() => {
          const ids = selection.selectedIds;
          removeRecords([...ids], `تم حذف ${ids.size} سجل`);
          selection.clear();
          setConfirmBulkDelete(false);
        }}
        onCancel={() => setConfirmBulkDelete(false)}
      />
      <ConfirmDialog
        open={deleting !== null}
        destructive
        title={`حذف تالف ${deleting?.productName ?? ''}`}
        description={<>سيتم حذف هذا السجل نهائياً. لا يمكن التراجع عن هذا الإجراء.</>}
        confirmLabel="حذف السجل"
        doneMessage={false}
        onConfirm={() => {
          if (!deleting) return;
          removeRecords([deleting.id], 'تم حذف السجل');
          if (selection.isSelected(deleting.id)) selection.toggle(deleting.id);
          setDeleting(null);
        }}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
};
