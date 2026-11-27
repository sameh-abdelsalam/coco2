import React from 'react';
import { Eye, Pencil, Trash2 } from 'lucide-react';
import { cn } from 'cn';
import { AccordionFields, SelectionCheckbox, StatusChanger, selectedRowClass } from '@/components/data-table';
import { OrderLink } from '@/components/data-table/record-no';
import { AccordionCell, DETAILS_ROW, rowClass } from '@/components/common/ModulePage';
import { currentActor } from '@/components/common/PinGate';
import { CONDITION_LABELS, RETURN_STATUSES, customerBalance, isDamaged, itemsValue, type ReturnCase, type ReturnStatus } from '@/lib/returns-store';
import { setReturnStatus, settleReturnCase } from '@/lib/api/returns-api';
import { reportFailure } from '@/lib/api/records';
import { notify } from '@/lib/notify';
import { balanceLabel, dateLabel, money, moneyOf, statusOf, typeLabel, type ReturnPanel } from './returns-list-config';

type Props = {
  c: ReturnCase;
  selected: boolean;
  onSelect: () => void;
  isOpen: (panel?: ReturnPanel) => boolean;
  openPanel: ReturnPanel | undefined;
  onToggle: (panel: ReturnPanel) => void;
  onEdit: () => void;
  onOpenOrder: () => void;
  onDelete: () => void;
  /** Refund or collect window for this case. */
  onMoney: (mode: 'refund' | 'collect') => void;
  onWaive: () => void;
  /** The pieces arrived: the inspection window decides where they go. */
  onInspect: (status: ReturnStatus) => void;
};

/** One refusal, return or exchange row and its items, shipping, money and status accordions. */
export const ReturnRow: React.FC<Props> = ({ c, selected, onSelect, isOpen, openPanel, onToggle, onEdit, onOpenOrder, onDelete, onMoney, onWaive, onInspect }) => {
  const st = statusOf(c.status);
  const ms = moneyOf(c.moneyStatus);
  const damaged = c.items.filter((i) => isDamaged(i.condition)).reduce((s, i) => s + i.quantity, 0);
  const pieces = c.items.reduce((s, i) => s + i.quantity, 0);
  const bal = customerBalance(c);
  return (
    <React.Fragment>
      <tr aria-selected={selected} className={rowClass(selected, isOpen(), selectedRowClass)}>
        <td className="py-3 px-1 align-middle">
          <SelectionCheckbox state={selected} onChange={onSelect} label={`تحديد ${c.orderNumber}`} />
        </td>
        <td className="py-3 px-1.5 align-middle font-bold font-mono text-[11px] text-[#17212F] whitespace-nowrap">
          <OrderLink orderNumber={c.orderNumber} />
          {c.number && <div className="font-normal text-[10px] text-[#68778A]">{c.number}</div>}
        </td>
        <td className="py-3 px-1.5 align-middle">
          <span className="block font-bold text-[#17212F]">{c.customerName}</span>
          <span className="block text-[10px] text-[#526174] mt-0.5">{dateLabel(c.date)}</span>
        </td>
        <td className="py-3 px-1.5 align-middle font-bold text-[#17212F] whitespace-nowrap">{typeLabel(c.type)}</td>
        <td className="py-3 px-1 align-middle whitespace-nowrap">
          <AccordionCell open={isOpen('items')} onClick={() => onToggle('items')} title="عرض القطع">
            <span className="font-bold text-[#17212F]">{pieces} قطعة</span>
            {damaged > 0 && <span className="text-[10px] font-bold text-rose-600">({damaged} تالف)</span>}
          </AccordionCell>
        </td>
        <td className="py-3 px-1 align-middle whitespace-nowrap">
          <AccordionCell open={isOpen('shipping')} onClick={() => onToggle('shipping')} title="تفاصيل تكلفة الشحن">
            <span className="font-bold text-[#17212F]">{money(c.shippingCost)}</span>
          </AccordionCell>
        </td>
        <td className={cn('py-3 px-1.5 align-middle font-bold whitespace-nowrap', bal > 0 ? 'text-amber-600' : bal < 0 ? 'text-rose-600' : 'text-[#526174]')}>
          {balanceLabel(c)}
        </td>
        <td className="py-3 px-1 align-middle">
          <AccordionCell open={isOpen('money')} onClick={() => onToggle('money')} title="تسوية المبالغ مع العميل">
            <span className={cn('font-bold leading-tight', ms.color)}>{ms.label}</span>
          </AccordionCell>
        </td>
        <td className="py-3 px-1 align-middle">
          <AccordionCell open={isOpen('status')} onClick={() => onToggle('status')} title="أين القطع الآن؟">
            <span className={cn('font-bold leading-tight', st.color)}>{st.label}</span>
          </AccordionCell>
        </td>
        <td className="py-3 px-2 align-middle whitespace-nowrap">
          <div className="inline-flex items-center gap-1">
            <button type="button" onClick={onEdit} title="تعديل" aria-label={`تعديل ${c.orderNumber}`} className="motion-micro p-1.5 rounded-icon bg-white text-[#17212F] border border-[#C5CED9] cursor-pointer">
              <Pencil className="w-3.5 h-3.5" />
            </button>
            {c.orderId && (
              <button type="button" onClick={onOpenOrder} title="فتح الطلب" aria-label={`فتح الطلب ${c.orderNumber}`} className="motion-micro p-1.5 rounded-icon bg-white text-[#17212F] border border-[#C5CED9] cursor-pointer">
                <Eye className="w-3.5 h-3.5" />
              </button>
            )}
            <button type="button" onClick={onDelete} title="حذف" aria-label={`حذف ${c.orderNumber}`} className="motion-micro p-1.5 rounded-icon bg-white text-rose-600 border border-rose-200 cursor-pointer">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </td>
      </tr>
      {isOpen() && (
        <tr className={DETAILS_ROW}>
          <td colSpan={10} className="px-3 py-2.5">
            <div className="w-0 min-w-full">
              {openPanel === 'items' && (
                <div className="motion-enter w-full text-xs text-center">
                  <div className="grid grid-cols-[2fr_1.5fr_1fr_1fr_1fr] gap-x-4 text-[11px] text-[#526174] pb-2 mb-1 border-b border-[#00A844]/30">
                    {['المنتج', 'المتغير', 'الكمية', 'السعر', 'الحالة'].map((h) => (
                      <span key={h}>{h}</span>
                    ))}
                  </div>
                  {c.items.map((i, k) => (
                    <div key={k} className="grid grid-cols-[2fr_1.5fr_1fr_1fr_1fr] gap-x-4 items-center py-1.5 border-b border-[#00A844]/15 last:border-b-0">
                      <span className="font-bold text-[#17212F]">{i.name}</span>
                      <span className="text-[#526174]">{i.variant || '-'}</span>
                      <span className="font-bold">{i.quantity}</span>
                      <span>{money(i.unitPrice * i.quantity)}</span>
                      <span className={cn('font-bold', isDamaged(i.condition) ? 'text-rose-600' : 'text-[#007E33]')}>{CONDITION_LABELS[i.condition]}</span>
                    </div>
                  ))}
                  {c.reason && (
                    <p className="mt-2 text-[#526174]">
                      السبب: <span className="font-bold text-[#17212F]">{c.reason}</span>
                    </p>
                  )}
                </div>
              )}
              {openPanel === 'shipping' && (
                <AccordionFields
                  fields={[
                    { label: 'تكلفة الشحن على المتجر', value: money(c.shippingCost) },
                    { label: 'يدفعها العميل', value: money(c.customerShare) },
                    { label: 'يتحملها المتجر', value: money(c.shippingCost - c.customerShare) },
                    { label: 'المسؤولية', value: c.faultBy === 'store' ? 'خطأ من المتجر (مجاني للعميل)' : 'على العميل' },
                    { label: 'رقم تتبع الرجوع', value: c.returnTracking ?? 'غير مسجل', ltr: !!c.returnTracking },
                    { label: 'قيمة القطع', value: money(itemsValue(c.items)) },
                  ]}
                />
              )}
              {openPanel === 'money' && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-right">
                  <span className="shrink-0 font-bold text-[#526174]">
                    {moneyOf(c.moneyStatus).label}
                    {customerBalance(c) !== 0 && <> ({money(Math.abs(customerBalance(c)))})</>}
                  </span>
                  {c.moneyStatus === 'refund_pending' && (
                    <button type="button" onClick={() => onMoney('refund')} className="motion-micro motion-press px-3 py-1.5 rounded-control bg-[#00A844] text-white font-bold cursor-pointer">
                      رد المبلغ للعميل
                    </button>
                  )}
                  {c.moneyStatus === 'collect_pending' && (
                    <>
                      <button type="button" onClick={() => onMoney('collect')} className="motion-micro motion-press px-3 py-1.5 rounded-control bg-[#00A844] text-white font-bold cursor-pointer">
                        سجّل أن العميل دفع
                      </button>
                      <button type="button" onClick={() => {
                          void settleReturnCase(c, 'carry_forward', undefined, currentActor()).then((error) => {
                            if (error) return reportFailure(error);
                            notify.info('يُضاف المبلغ على طلب العميل القادم', { description: `${money(Math.abs(customerBalance(c)))} - ${c.customerName}` });
                          });
                        }} className="motion-micro motion-press px-3 py-1.5 rounded-control bg-white border border-[#C5CED9] text-[#17212F] font-bold cursor-pointer">
                        أضفه على طلبه القادم
                      </button>
                      <button type="button" onClick={onWaive} className="motion-micro motion-press px-3 py-1.5 rounded-control bg-white border border-rose-200 text-rose-600 font-bold cursor-pointer">
                        تنازل عن المبلغ
                      </button>
                    </>
                  )}
                  {c.moneyStatus === 'carried_forward' && (
                    <span className="text-[#526174]">{c.carriedToOrder ? `أُضيف على الطلب ${c.carriedToOrder}` : 'يظهر تلقائيًا عند إنشاء طلب جديد لنفس الرقم.'}</span>
                  )}
                  <span className="basis-full text-[11px] text-[#68778A]">{c.orderId ? 'يُسجَّل المبلغ في حساب الطلب أيضًا، فتبقى الأرقام واحدة في كل الصفحات.' : 'حالة قديمة غير مرتبطة بطلب.'}</span>
                </div>
              )}
              {openPanel === 'status' && (
                <StatusChanger
                  inline
                  title="أين القطع الآن؟"
                  // Once the pieces arrived and were checked, they cannot go back to "with the customer".
                  options={c.received ? RETURN_STATUSES.filter((s) => s.id === 'received' || s.id === 'closed') : RETURN_STATUSES}
                  value={c.status}
                  onChange={(id) => {
                    const to = id as ReturnStatus;
                    if (!c.received && (to === 'received' || to === 'closed')) onInspect(to);
                    else {
                      void setReturnStatus(c, to).then((error) => {
                        if (error) return reportFailure(error);
                        notify.success(statusOf(to).label, { description: c.orderNumber });
                      });
                    }
                  }}
                />
              )}
            </div>
          </td>
        </tr>
      )}
    </React.Fragment>
  );
};
