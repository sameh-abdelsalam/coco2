import React, { useEffect, useState } from 'react';
import { Users } from 'lucide-react';
import { Card, CardTable } from '@/components/ui/card';
import { StatusTabs, TablePagination } from '@/components/common/ModulePage';
import { EmptyTableRow, NotAvailable, TABLE_PAGE_SIZE } from '@/components/data-table';
import { ApiError, errorMessage } from '@/lib/api/client';
import { fetchPlatformStores, type PlatformStoresPage } from '@/lib/api/subscription-api';
import { formatMoney } from '@/lib/money';
import { formatCairoTime } from '@/lib/order-dates';
import { notify } from '@/lib/notify';

const COLS = 5;
const day = (iso: string) => formatCairoTime(iso, { dateStyle: 'medium' });

/**
 * Every store's subscription (owner 2026-12-07), for the platform admins named on the server
 * (PLATFORM_ADMIN_EMAILS); anyone else gets 403 and the card is not shown.
 */
export const PlatformStoresCard: React.FC = () => {
  const [tab, setTab] = useState<'all' | 'paid'>('paid');
  const [page, setPage] = useState(1);
  const [res, setRes] = useState<PlatformStoresPage | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let live = true;
    fetchPlatformStores(page, tab === 'paid')
      .then((r) => live && setRes(r))
      .catch((e) => {
        if (!live) return;
        if (e instanceof ApiError && e.status === 403) setHidden(true);
        else notify.error('تعذر تحميل المتاجر', { description: errorMessage(e) });
      });
    return () => {
      live = false;
    };
  }, [tab, page]);

  // Shown only after the API says yes, so a merchant never sees it flash before the 403.
  if (hidden || !res) return null;
  const rows = res?.data ?? [];
  const totalPages = Math.max(1, Math.ceil((res?.total ?? 0) / (res?.pageSize || TABLE_PAGE_SIZE)));

  return (
    <Card icon={Users} title="اشتراكات المتاجر" description="كل متجر على المنصة: مالكه، وحالة اشتراكه، وآخر دفعة منه. يظهر لإدارة المنصة فقط.">
      <StatusTabs
        value={tab}
        onChange={(t) => {
          setTab(t);
          setPage(1);
        }}
        tabs={[
          { id: 'paid', label: 'المشتركون الآن', count: res?.counts.paid ?? 0 },
          { id: 'all', label: 'كل المتاجر', count: res?.counts.all ?? 0 },
        ]}
      />
      <CardTable>
        <table className="table-auto w-full even-cols text-xs text-center">
          <thead className="bg-[#EAF7F0] border-b border-[#A8A8A8] text-[#333333]">
            <tr>
              <th className="px-2 py-2.5">المتجر</th>
              <th className="px-2 py-2.5">المالك</th>
              <th className="px-2 py-2.5">الاشتراك</th>
              <th className="px-2 py-2.5">آخر دفعة</th>
              <th className="px-2 py-2.5">رقم العملية في EasyKash</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#C8C8C8]">
            {rows.length === 0 && <EmptyTableRow colSpan={COLS} loading={!res} filtered={tab === 'paid'} empty="لا توجد متاجر بعد." noMatch="لا يوجد متجر مشترك الآن." />}
            {rows.map((s) => (
              <tr key={s.id}>
                <td className="px-2 py-2.5">
                  <div className="font-medium text-[#333333]">{s.name}</div>
                  <div className="text-[#737373]" dir="ltr">
                    {s.slug}
                  </div>
                </td>
                <td className="px-2 py-2.5" dir="ltr">
                  {s.ownerEmail || <NotAvailable />}
                </td>
                <td className={`px-2 py-2.5 ${s.active ? 'text-[#15803D]' : 'text-amber-800'}`}>
                  {s.active && s.paidUntil ? `ساري حتى ${day(s.paidUntil)}` : s.paidUntil ? `انتهى في ${day(s.paidUntil)}` : 'لم يشترك'}
                </td>
                <td className="px-2 py-2.5">
                  {s.lastPaidAt && s.lastAmount != null ? (
                    <>
                      <div>{formatMoney(s.lastAmount)}</div>
                      <div className="text-[#737373]">
                        {day(s.lastPaidAt)}
                        {s.lastMethod ? ` - ${s.lastMethod}` : ''}
                      </div>
                    </>
                  ) : (
                    <NotAvailable />
                  )}
                </td>
                <td className="px-2 py-2.5" dir="ltr">
                  {s.lastRef || <NotAvailable />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {(res?.total ?? 0) > 0 && <TablePagination page={page} totalPages={totalPages} onPage={setPage} shown={rows.length} total={res?.total ?? 0} noun="متجر" />}
      </CardTable>
    </Card>
  );
};
