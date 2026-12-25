import { canEdit, canStep } from '@/lib/permissions';
import { countWords } from '@/lib/count-words';
import React, { useRef, useState } from 'react';
import { Eye, Pencil, Trash2 } from 'lucide-react';
import { cn } from 'cn';
import { AccordionFields, SelectionCheckbox, StatusChanger, selectedRowClass, AccordionRow, DetailsTable } from '@/components/data-table';
import { OrderLink, RecordNo } from '@/components/data-table/record-no';
import { AccordionCell, DETAILS_ROW, rowClass } from '@/components/common/ModulePage';
import { CONDITION_LABELS, RETURN_STATUSES, customerBalance, isDamaged, itemsValue, type ReturnCase, type ReturnStatus } from '@/lib/returns-store';
import { setReturnStatus, settleReturnCase } from '@/lib/api/returns-api';
import { reportFailure } from '@/lib/api/records';
import { notify } from '@/lib/notify';
import { balanceLabel, dateLabel, money, moneyOf, statusOf, typeLabel, type ReturnPanel } from './returns-list-config';
import { leavingProps } from '@/lib/collection';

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
  // One write at a time: a double click must not settle the money or change the status twice.
  const busy = useRef(false);
  const [writing, setWriting] = useState(false);
  const writeOnce = (run: () => Promise<string | undefined>, done: () => void) => {
    if (busy.current) return;
    busy.current = true;
    setWriting(true);
    void run().then((error) => {
      busy.current = false;
      setWriting(false);
      if (error) return reportFailure(error);
      done();
    });
  };
  return (
    <React.Fragment>
      <tr {...leavingProps(c.id)} aria-selected={selected} className={rowClass(selected, isOpen(), selectedRowClass)}>
        <td className="py-3 px-1 align-middle">
          <SelectionCheckbox state={selected} onChange={onSelect} label={`تحديد ${c.orderNumber}`} />
        </td>
        <td className="py-3 px-1.5 align-middle font-bold font-mono text-[11px] text-[var(--c-text)] whitespace-nowrap">
          <OrderLink orderNumber={c.orderNumber} />
          <RecordNo number={c.number} />
        </td>
        <td className="py-3 px-1.5 align-middle">
          <span className="block font-bold text-[var(--c-text)]">{c.customerName}</span>
          <span className="block text-[10px] text-[var(--c-text-2)] mt-0.5">{dateLabel(c.date)}</span>
        </td>
        <td className="py-3 px-1.5 align-middle font-bold text-[var(--c-text)] whitespace-nowrap">{typeLabel(c.type)}</td>
        <td className="py-3 px-1 align-middle whitespace-nowrap">
          <AccordionCell open={isOpen('items')} onClick={() => onToggle('items')} title="عرض القطع">
            <span className="font-bold text-[var(--c-text)]">{countWords(pieces, 'piece')}</span>
            {damaged > 0 && <span className="text-[10px] font-bold text-rose-600">({damaged} تالف)</span>}
          </AccordionCell>
        </td>
        <td className="py-3 px-1 align-middle whitespace-nowrap">
          <AccordionCell open={isOpen('shipping')} onClick={() => onToggle('shipping')} title="تفاصيل تكلفة الشحن">
            <span className="font-bold text-[var(--c-text)]">{money(c.shippingCost)}</span>
          </AccordionCell>
        </td>
        <td className={cn('py-3 px-1.5 align-middle font-bold whitespace-nowrap', bal > 0 ? 'text-amber-600' : bal < 0 ? 'text-rose-600' : 'text-[var(--c-text-2)]')}>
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
            {canEdit('returns') && (
              <button
                type="button"
                onClick={onEdit}
                title="تعديل"
                aria-label={`تعديل ${c.orderNumber}`}
                className="motion-micro p-1.5 rounded-icon bg-[var(--c-surface)] text-[var(--c-text)] border border-[var(--c-line-strong)] cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
            {c.orderId && (
              <button
                type="button"
                onClick={onOpenOrder}
                title="فتح الطلب"
                aria-label={`فتح الطلب ${c.orderNumber}`}
                className="motion-micro p-1.5 rounded-icon bg-[var(--c-surface)] text-[var(--c-text)] border border-[var(--c-line-strong)] cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
              </button>
            )}
            {canEdit('returns') && (
              <button
                type="button"
                onClick={onDelete}
                title="حذف"
                aria-label={`حذف ${c.orderNumber}`}
                className="motion-micro p-1.5 rounded-icon bg-[var(--c-surface)] text-rose-700 border border-rose-300 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </td>
      </tr>
      <AccordionRow open={isOpen()} colSpan={10} className={DETAILS_ROW}>
        <div className="w-0 min-w-full">
          {openPanel === 'items' && (
            <div className="w-full text-xs text-center">
              <DetailsTable
                headers={['المنتج', 'المتغير', 'الكمية', 'السعر', 'الحالة']}
                rows={c.items.map((i) => [
                  <span className="font-bold">{i.name}</span>,
                  <span className="text-[var(--c-text-2)]">{i.variant || '-'}</span>,
                  <span className="font-bold">{i.quantity}</span>,
                  money(i.unitPrice * i.quantity),
                  <span className={cn('font-bold', isDamaged(i.condition) ? 'text-rose-600' : 'text-[var(--c-brand)]')}>{CONDITION_LABELS[i.condition]}</span>,
                ])}
              />
              {c.reason && (
                <p className="mt-2 text-[var(--c-text-2)]">
                  السبب: <span className="font-bold text-[var(--c-text)]">{c.reason}</span>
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
                { label: 'المسؤولية', value: c.faultBy === 'store' ? 'خطأ من المتجر' : 'على العميل' },
                { label: 'رقم تتبع الرجوع', value: c.returnTracking ?? 'غير مسجل', ltr: !!c.returnTracking },
                { label: 'قيمة القطع', value: money(itemsValue(c.items)) },
              ]}
            />
          )}
          {openPanel === 'money' && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-right">
              <span className="shrink-0 font-bold text-[var(--c-text-2)]">
                {moneyOf(c.moneyStatus).label}
                {customerBalance(c) !== 0 && <> ({money(Math.abs(customerBalance(c)))})</>}
              </span>
              {c.moneyStatus === 'refund_pending' && canStep('refund') && (
                <button
                  type="button"
                  onClick={() => onMoney('refund')}
                  className="motion-micro motion-press px-3 py-1.5 rounded-control bg-[var(--c-brand)] text-[var(--c-on-brand)] font-bold cursor-pointer"
                >
                  رد المبلغ للعميل
                </button>
              )}
              {c.moneyStatus === 'collect_pending' && canEdit('returns') && (
                <>
                  <button
                    type="button"
                    onClick={() => onMoney('collect')}
                    className="motion-micro motion-press px-3 py-1.5 rounded-control bg-[var(--c-brand)] text-[var(--c-on-brand)] font-bold cursor-pointer"
                  >
                    سجّل أن العميل دفع
                  </button>
                  <button
                    type="button"
                    disabled={writing}
                    onClick={() =>
                      writeOnce(
                        () => settleReturnCase(c, 'carry_forward', undefined),
                        () => notify.info('يُضاف المبلغ على طلب العميل القادم', { description: `${money(Math.abs(customerBalance(c)))} - ${c.customerName}` }),
                      )
                    }
                    className="motion-micro motion-press px-3 py-1.5 rounded-control bg-[var(--c-surface)] border border-[var(--c-line-strong)] text-[var(--c-text)] font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    أضفه على طلبه القادم
                  </button>
                  <button
                    type="button"
                    onClick={onWaive}
                    className="motion-micro motion-press px-3 py-1.5 rounded-control bg-[var(--c-surface)] border border-rose-300 text-rose-700 font-bold cursor-pointer"
                  >
                    تنازل عن المبلغ
                  </button>
                </>
              )}
              {c.moneyStatus === 'carried_forward' && (
                <span className="text-[var(--c-text-2)]">
                  {c.carriedToOrder ? (
                    <>
                      أُضيف على الطلب <OrderLink orderNumber={c.carriedToOrder} />
                    </>
                  ) : (
                    'يظهر تلقائيًا عند إنشاء طلب جديد لنفس الرقم.'
                  )}
                </span>
              )}
              <span className="basis-full text-[11px] text-[var(--c-muted)]">
                {c.orderId ? 'يُسجَّل المبلغ في حساب الطلب أيضًا، فتبقى الأرقام واحدة في كل الصفحات.' : 'حالة قديمة غير مرتبطة بطلب.'}
              </span>
            </div>
          )}
          {openPanel === 'status' && (
            <StatusChanger
              inline
              title="أين القطع الآن؟"
              // Once the pieces arrived and were checked, they cannot go back to "with the customer".
              options={c.received ? RETURN_STATUSES.filter((s) => s.id === 'received' || s.id === 'closed') : RETURN_STATUSES}
              value={c.status}
              disabled={!canEdit('returns')}
              onChange={(id) => {
                const to = id as ReturnStatus;
                if (!c.received && (to === 'received' || to === 'closed')) onInspect(to);
                else
                  writeOnce(
                    () => setReturnStatus(c, to),
                    () => notify.success(statusOf(to).label, { description: c.orderNumber }),
                  );
              }}
            />
          )}
        </div>
      </AccordionRow>
    </React.Fragment>
  );
};
