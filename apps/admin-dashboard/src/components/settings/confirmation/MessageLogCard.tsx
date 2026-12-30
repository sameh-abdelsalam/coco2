import { History } from 'lucide-react';
import { useLastSeen } from '@/lib/last-seen';
import React, { useState } from 'react';
import { WhatsAppIcon } from '@/components/common/BrandIcons';
import { Card, CardTable } from '@/components/ui/card';
import { AccordionCell, DETAILS_ROW, StatusTabs, TablePagination } from '@/components/common/ModulePage';
import { DataTable, AccordionRow, DetailsTable, EmptyTableRow, NotAvailable, OrderLink, StatusNote, TABLE_PAGE_SIZE, useRowAccordion } from '@/components/data-table';
import { fetchWaLog, formatWaTime, localPhone, WA_KIND_LABEL, WA_STATUS, type WaLogPage, type WaLogTab } from '@/lib/api/whatsapp-log-api';
import { DateLines } from '@/components/common/DateLines';

const COLS = 6;
const EMPTY_COUNTS = { all: 0, waiting: 0, sent: 0, failed: 0 };

/**
 * سجل الرسائل (owner, 2026-11-30): every WhatsApp message the store sent or tried to send, when,
 * and what happened to it. Opening a row shows the message text and, for a failed one, why.
 */
export const MessageLogCard: React.FC = () => {
  const [tab, setTab] = useState<WaLogTab>('all');
  const [page, setPage] = useState(1);
  const [again, setAgain] = useState(0);
  const acc = useRowAccordion<'text'>();

  // The worker sends the messages and says nothing to open screens: a page older than a minute, or
  // read again when opened. shortcut: no wa-log signal from the worker, add one if a minute is too slow.
  const seen = useLastSeen(`wa-log:${tab}:${page}`, () => fetchWaLog(tab, page), { areas: ['wa-log'], again, maxAge: 60_000 });
  const res: WaLogPage | null = seen.data;
  const failed = seen.data ? '' : seen.error;

  const counts = res?.counts ?? EMPTY_COUNTS;
  const rows = res?.data ?? [];
  const totalPages = Math.max(1, Math.ceil((res?.total ?? 0) / (res?.pageSize || TABLE_PAGE_SIZE)));
  const choose = (t: WaLogTab) => {
    setTab(t);
    setPage(1);
  };

  return (
    <Card icon={History} title="سجل الرسائل" description="كل رسالة واتساب أرسلها المتجر للعملاء: وقتها، ولمن، وهل وصلت. اضغط على الرسالة لقراءة نصها.">
      <StatusTabs
        value={tab}
        onChange={choose}
        tabs={[
          { id: 'all', label: 'الكل', count: counts.all },
          { id: 'sent', label: 'أُرسلت', count: counts.sent },
          { id: 'waiting', label: 'في انتظار الإرسال', count: counts.waiting },
          { id: 'failed', label: 'لم تُرسل', count: counts.failed, attention: true },
        ]}
      />
      {failed && !res && (
        <div className="flex flex-wrap items-center gap-2">
          <StatusNote tone="danger" text={`تعذّر تحميل سجل الرسائل. ${failed}`} />
          <button type="button" onClick={() => setAgain((n) => n + 1)} className="motion-micro text-xs font-bold text-[var(--c-brand)] cursor-pointer">
            حاول مرة أخرى
          </button>
        </div>
      )}
      <CardTable>
        <DataTable className="table-auto w-full even-cols text-xs text-center">
          <thead className="bg-[var(--c-brand-soft)] border-b border-[var(--c-line-strong)] text-[var(--c-text)]">
            <tr>
              <th className="px-2 py-2.5">وقت الطلب</th>
              <th className="px-2 py-2.5">العميل</th>
              <th className="px-2 py-2.5">الطلب</th>
              <th data-title className="px-2 py-2.5">
                نوع الرسالة
              </th>
              <th className="px-2 py-2.5">الحالة</th>
              <th className="px-2 py-2.5">وقت الإرسال</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--c-line)]">
            {rows.length === 0 && (
              <EmptyTableRow
                colSpan={COLS}
                loading={!res && !failed}
                failed={!!failed}
                filtered={tab !== 'all'}
                empty="لا توجد رسائل مرسلة بعد."
                noMatch="لا توجد رسائل مطابقة لهذا التبويب."
              />
            )}
            {rows.map((m) => {
              const open = acc.isOpen(m.id);
              const st = WA_STATUS[m.status] ?? WA_STATUS.waiting;
              return (
                <React.Fragment key={m.id}>
                  <tr className={open ? 'bg-[var(--c-brand-soft)] [&>td:first-child]:shadow-[inset_-3px_0_0_var(--c-brand)]' : undefined}>
                    <td className="px-2 py-2.5">
                      <DateLines text={formatWaTime(m.createdAt)} />
                    </td>
                    <td className="px-2 py-2.5">
                      <div>{m.customer || <span className="text-[var(--c-muted)]">عميل</span>}</div>
                      <div className="text-[var(--c-text-2)]" dir="ltr">
                        {localPhone(m.phone)}
                      </div>
                    </td>
                    <td className="px-2 py-2.5">{m.orderNumber ? <OrderLink orderNumber={m.orderNumber} /> : <NotAvailable />}</td>
                    <td className="px-2 py-2.5">
                      <AccordionCell open={open} onClick={() => acc.toggle(m.id, 'text')} title="عرض نص الرسالة">
                        <WhatsAppIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>{WA_KIND_LABEL[m.kind] ?? 'رسالة'}</span>
                      </AccordionCell>
                    </td>
                    <td className={`px-2 py-2.5 ${st.cls}`}>{st.label}</td>
                    <td className="px-2 py-2.5">{m.doneAt ? <DateLines text={formatWaTime(m.doneAt)} /> : <NotAvailable />}</td>
                  </tr>
                  <AccordionRow open={open} colSpan={COLS} className={DETAILS_ROW}>
                    <div className="w-0 min-w-full space-y-2">
                      {m.status === 'failed' && <StatusNote tone="danger" text={`لم تصل الرسالة للعميل${m.error ? `: ${m.error}` : '.'}`} />}
                      {m.status === 'waiting' && (
                        <StatusNote
                          tone="waiting"
                          text={`${m.error ? `آخر محاولة: ${m.error}. ` : ''}الرسالة في الطابور، وتُرسل عندما يكون رقم واتساب متصلًا وفي حدود الإرسال اليومي.`}
                        />
                      )}
                      <DetailsTable
                        headers={['نص الرسالة']}
                        rows={[
                          [
                            <p key="t" className="whitespace-pre-line text-right leading-relaxed">
                              {m.text}
                            </p>,
                          ],
                        ]}
                      />
                    </div>
                  </AccordionRow>
                </React.Fragment>
              );
            })}
          </tbody>
        </DataTable>
        {(res?.total ?? 0) > 0 && <TablePagination page={page} totalPages={totalPages} onPage={setPage} shown={rows.length} total={res?.total ?? 0} noun="رسالة" />}
      </CardTable>
    </Card>
  );
};
