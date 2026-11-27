import React from 'react';
import { Eye } from 'lucide-react';
import { cn } from 'cn';
import { AccordionFields, SelectionCheckbox, selectedRowClass } from '@/components/data-table';
import { OrderLink, RecordNo } from '@/components/data-table/record-no';
import { AccordionCell, DETAILS_ROW, rowClass } from '@/components/common/ModulePage';
import { netAmount, type CollectionItem } from '@/lib/collections-store';
import { formatMoney as money } from '@/lib/money';
import { actionBtn, dateLabel, statusOf, type CollectionPanel } from './collections-list-config';

type Props = {
  c: CollectionItem;
  selected: boolean;
  onSelect: () => void;
  isOpen: (panel?: CollectionPanel) => boolean;
  openPanel: CollectionPanel | undefined;
  onToggle: (panel: CollectionPanel) => void;
  onEditOrder: () => void;
  onOpenOrder: () => void;
  /** Opens the remittance window for this amount. */
  onRemit: () => void;
  /** A short remittance: the missing amount arrived (true) or becomes the holder's fees (false). */
  onSettle: (arrived: boolean) => void;
};

/** One cash-on-delivery amount row and its amount and status accordions. */
export const CollectionRow: React.FC<Props> = ({ c, selected, onSelect, isOpen, openPanel, onToggle, onEditOrder, onOpenOrder, onRemit, onSettle }) => {
  const st = statusOf(c.status);
  return (
    <React.Fragment>
      <tr aria-selected={selected} className={rowClass(selected, isOpen(), selectedRowClass)}>
        <td className="py-3 px-1 align-middle">
          <SelectionCheckbox state={selected} onChange={onSelect} label={`تحديد ${c.orderNumber}`} />
        </td>
        <td className="py-3 px-1.5 align-middle font-bold font-mono text-[11px] text-[#17212F] whitespace-nowrap"><OrderLink orderNumber={c.orderNumber} />{c.remittanceNumber && <RecordNo number={c.remittanceNumber} />}</td>
        <td className="py-3 px-1.5 align-middle font-bold text-[#17212F]">{c.customerName}</td>
        <td className="py-3 px-1.5 align-middle">
          <span className="block font-bold text-[#17212F]">{c.holder}</span>
          <span className="block text-[10px] text-[#526174] mt-0.5">{c.holderType === 'company' ? 'شركة شحن' : 'مندوب المتجر'}</span>
        </td>
        <td className="py-3 px-1 align-middle whitespace-nowrap">
          <AccordionCell open={isOpen('amount')} onClick={() => onToggle('amount')} title="تفاصيل المبلغ">
            <span className="font-bold text-[#17212F]">{money(netAmount(c))}</span>
          </AccordionCell>
        </td>
        <td className="py-3 px-1.5 align-middle text-[#526174] whitespace-nowrap">{dateLabel(c.collectedAt) || '-'}</td>
        <td className="py-3 px-1 align-middle">
          <AccordionCell open={isOpen('status')} onClick={() => onToggle('status')} title="الإجراءات">
            <span className={cn('font-bold leading-tight', st.color)}>{st.label}</span>
          </AccordionCell>
        </td>
        <td className="py-3 px-2 align-middle whitespace-nowrap">
          {c.orderId ? (
            <button type="button" onClick={onEditOrder} title="فتح الطلب" aria-label={`فتح الطلب ${c.orderNumber}`} className="motion-micro p-1.5 rounded-icon bg-white text-[#17212F] border border-[#C5CED9] cursor-pointer">
              <Eye className="w-3.5 h-3.5" />
            </button>
          ) : (
            <span className="text-[#68778A]">-</span>
          )}
        </td>
      </tr>
      {isOpen() && (
        <tr className={DETAILS_ROW}>
          <td colSpan={8} className="px-3 py-2.5">
            <div className="w-0 min-w-full">
              {openPanel === 'amount' && (
                <AccordionFields
                  fields={[
                    { label: 'المحصَّل من العميل', value: money(c.amount) },
                    { label: 'رسوم الجهة', value: money(c.fees) },
                    { label: 'الصافي لك', value: money(netAmount(c)) },
                    { label: 'تاريخ التوريد', value: dateLabel(c.remittedAt) },
                    { label: 'رقم التوريد', value: c.remittanceNumber },
                    { label: 'مرجع التوريد', value: c.remittanceRef },
                  ]}
                />
              )}
              {openPanel === 'status' && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-right">
                  <span className="shrink-0 font-bold text-[#526174]">
                    {c.status === 'out_for_delivery'
                      ? 'يتحول إلى «محصَّل» تلقائيًا عند تسجيل توصيل الطلب.'
                      : c.status === 'held'
                        ? `${money(netAmount(c))} لدى ${c.holder}، بانتظار التوريد.`
                        : c.status === 'short'
                          ? `وصل ناقصًا ${money(c.shortAmount ?? 0)}، قيد المطالبة مع ${c.holder}.`
                          : `تم التوريد في ${dateLabel(c.remittedAt)}.`}
                  </span>
                  {c.status === 'held' && (
                    <button type="button" onClick={onRemit} className={actionBtn(true)}>
                      تسجيل توريد هذا المبلغ
                    </button>
                  )}
                  {c.status === 'short' && (
                    <>
                      <button type="button" onClick={() => onSettle(true)} className={actionBtn(true)}>
                        وصل المبلغ الناقص
                      </button>
                      <button type="button" onClick={() => onSettle(false)} className={actionBtn(false)}>
                        احتسابه رسومًا
                      </button>
                    </>
                  )}
                  {c.orderId && (
                    <button type="button" onClick={onOpenOrder} className={actionBtn(false)}>
                      فتح الطلب
                    </button>
                  )}
                </div>
              )}
            </div>
          </td>
        </tr>
      )}
    </React.Fragment>
  );
};
