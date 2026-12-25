import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserRound } from 'lucide-react';
import { WhatsAppIcon } from '@/components/common/BrandIcons';
import { TablePagination } from '@/components/common/ModulePage';
import { DataTable, DataTableToolbar, EmptyTableRow, StatusNote, TABLE_CARD, TABLE_PAGE_SIZE } from '@/components/data-table';
import { useServerPage } from '@/hooks/use-server-page';
import { formatMoney } from '@/lib/money';
import { formatCairoTime } from '@/lib/order-dates';
import { whatsappLink } from '@/lib/phone';
import { REFUSED_LIST, type RefusedCheckout } from '@/lib/refused-checkouts';

const REASONS: Record<RefusedCheckout['reason'], string> = {
  blocked: 'الرقم محظور في المتجر',
  busy: 'محاولات كثيرة جدًا من نفس الشبكة',
};

const COLUMNS = ['العميل', 'الموبايل', 'المنتجات', 'القيمة', 'السبب', 'آخر محاولة', 'إجراءات'];
const iconBtn = 'motion-micro p-1.5 rounded-icon border border-[var(--c-line)] bg-[var(--c-surface)] text-[var(--c-text)] cursor-pointer';

/** Checkouts the store refused in the last 30 days: contact the customer, or open the file to lift the block. */
export function RefusedCheckouts() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const query = (n: number) => new URLSearchParams({ page: String(n), limit: String(TABLE_PAGE_SIZE), search: search.trim() }).toString();
  const filterKey = query(1);
  const [pageState, setPageState] = useState({ key: filterKey, page: 1 });
  const currentPage = pageState.key === filterKey ? pageState.page : 1;
  const list = useServerPage(REFUSED_LIST, query(currentPage), search);
  const totalPages = Math.max(1, Math.ceil(list.total / TABLE_PAGE_SIZE));
  useEffect(() => {
    if (list.page && currentPage > totalPages) setPageState({ key: filterKey, page: totalPages });
  }, [list.page, currentPage, totalPages, filterKey]);

  return (
    <>
      <DataTableToolbar search={search} onSearchChange={setSearch} searchPlaceholder="ابحث باسم العميل أو رقم الموبايل..." />
      <div className={TABLE_CARD}>
        <DataTable className="even-cols w-full text-center table-auto border-collapse">
          <thead>
            <tr className="bg-[var(--c-brand-soft)] border-b border-[var(--c-line-strong)] text-[var(--c-text)] text-xs font-bold">
              {COLUMNS.map((h) => (
                <th key={h} className="py-3 px-1.5 text-center font-bold leading-tight">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--c-line)] text-xs">
            {list.loading || list.rows.length === 0 ? (
              <EmptyTableRow
                colSpan={COLUMNS.length}
                loading={list.loading}
                failed={list.failed}
                filtered={!!search.trim()}
                empty="لا توجد محاولات لم تكتمل خلال آخر 30 يومًا."
                noMatch="لا توجد محاولات مطابقة للبحث."
              />
            ) : (
              list.rows.map((r) => (
                <tr key={r.id}>
                  <td className="py-3 px-1.5 align-middle font-bold text-[var(--c-text)]">{r.customerName}</td>
                  <td className="py-3 px-1.5 align-middle" dir="ltr">
                    {r.phone}
                  </td>
                  <td className="py-3 px-1.5 align-middle break-words">{r.products}</td>
                  <td className="py-3 px-1.5 align-middle whitespace-nowrap font-bold text-[var(--c-text)]">{formatMoney(r.value)}</td>
                  <td className="py-3 px-1.5 align-middle">
                    <div className="flex justify-center">
                      <StatusNote tone="danger" text={REASONS[r.reason]} />
                    </div>
                  </td>
                  <td className="py-3 px-1.5 align-middle">
                    {formatCairoTime(r.lastAt)}
                    {r.tries > 1 && <span className="block text-[11px] text-[var(--c-text-2)]">عدد المحاولات {r.tries}</span>}
                  </td>
                  <td className="py-3 px-1.5 align-middle whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <a
                        href={whatsappLink(r.phone)}
                        target="_blank"
                        rel="noreferrer"
                        title="مراسلة العميل عبر واتساب"
                        aria-label={`مراسلة ${r.customerName} عبر واتساب`}
                        className={iconBtn}
                      >
                        <WhatsAppIcon className="w-3.5 h-3.5" />
                      </a>
                      {r.customerId && (
                        <button
                          type="button"
                          onClick={() => navigate(`/customers/${r.customerId}`)}
                          title="فتح ملف العميل لإدارة الحظر"
                          aria-label={`فتح ملف ${r.customerName}`}
                          className={iconBtn}
                        >
                          <UserRound className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </DataTable>
        <TablePagination
          page={Math.min(currentPage, totalPages)}
          totalPages={totalPages}
          onPage={(n) => setPageState({ key: filterKey, page: n })}
          shown={list.rows.length}
          total={list.total}
          noun="محاولة"
          summaryClassName="text-center sm:text-right"
        />
      </div>
    </>
  );
}
