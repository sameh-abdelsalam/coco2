import React from 'react';
import { Check, ChevronDown, Copy, Pencil, Trash2 } from 'lucide-react';
import { cn } from 'cn';
import { AccordionFields, ConfirmDialog, SelectionCheckbox, selectedRowClass, AccordionRow } from '@/components/data-table';
import { RecordNo } from '@/components/data-table/record-no';
import { Switch } from '@/components/ui/switch';
import { discountValueLabel, setDiscountsActive, type Discount } from '@/lib/discounts-store';
import { reportFailure } from '@/lib/api/records';
import { notify } from '@/lib/notify';
import { formatMoney } from '@/lib/money';
import { periodLabel, stateOf, typeLabel } from './discounts-list-config';
import { leavingProps } from '@/lib/collection';

type Props = {
  d: Discount;
  selected: boolean;
  onSelect: () => void;
  expanded: boolean;
  onToggle: () => void;
  /** The code was just copied (shows a check instead of the copy icon). */
  copied: boolean;
  onCopy: () => void;
  onEdit: () => void;
  onDelete: () => void;
};

/** One discount code row, its on/off switch and, when open, its usage details. */
export const DiscountRow: React.FC<Props> = ({ d, selected, onSelect, expanded, onToggle, copied, onCopy, onEdit, onDelete }) => {
  const st = stateOf(d);
  const [asking, setAsking] = React.useState(false);
  return (
    <React.Fragment>
      <tr
        {...leavingProps(d.id)}
        aria-selected={selected}
        className={cn(
          'motion-micro group cursor-default',
          selected ? selectedRowClass : expanded ? 'bg-[var(--c-brand-soft)] [&>td:first-child]:shadow-[inset_-3px_0_0_var(--c-brand)]' : '',
        )}
      >
        <td className="py-3 px-1 text-center align-middle">
          <SelectionCheckbox state={selected} onChange={onSelect} label={`تحديد ${d.code}`} />
        </td>
        <td className="py-3 px-1.5 align-middle whitespace-nowrap">
          <span className="inline-flex items-center gap-1">
            <span className="font-bold font-mono text-[var(--c-text)]" dir="ltr">
              {d.code}
            </span>
            <RecordNo number={d.number} />
            <button
              type="button"
              onClick={onCopy}
              title="نسخ الكود"
              aria-label={`نسخ الكود ${d.code}`}
              className="motion-micro w-6 h-6 rounded-icon text-[var(--c-text-2)] flex items-center justify-center cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[var(--c-brand)]" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </span>
        </td>
        <td className="py-3 px-1.5 align-middle text-[var(--c-text)]">{typeLabel(d.type)}</td>
        <td className="py-3 px-1.5 align-middle font-bold text-[var(--c-brand)] whitespace-nowrap">{discountValueLabel(d)}</td>
        <td className="py-3 px-1 align-middle whitespace-nowrap">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={expanded}
            title="عرض تفاصيل الكود"
            className="motion-micro inline-flex items-center gap-1 px-1.5 py-0.5 rounded-control cursor-pointer"
          >
            <span className="font-bold text-[var(--c-text)]">
              {d.used} {d.maxUses !== undefined ? `من ${d.maxUses}` : 'مرة'}
            </span>
            <ChevronDown className={cn('w-3.5 h-3.5 text-[var(--c-text-2)] shrink-0 motion-micro', expanded && 'rotate-180 text-[var(--c-brand)]')} />
          </button>
        </td>
        <td className="py-3 px-1.5 align-middle text-[var(--c-text-2)]">{periodLabel(d)}</td>
        <td className={cn('py-3 px-1.5 align-middle font-bold whitespace-nowrap', st.color)}>{st.label}</td>
        <td className="py-3 px-1.5 align-middle">
          <div className="inline-flex">
            <Switch checked={d.active} onChange={() => setAsking(true)} label={d.active ? `إيقاف ${d.code}` : `تشغيل ${d.code}`} className="[&>span:first-child]:sr-only" />
          </div>
          {/* Nothing saves on a switch (owner, 2026-12-04): the change is written only after confirming. */}
          <ConfirmDialog
            open={asking}
            destructive={d.active}
            title={d.active ? `إيقاف الكود ${d.code}` : `تشغيل الكود ${d.code}`}
            description={d.active ? 'لن يقبل المتجر هذا الكود في الطلبات الجديدة.' : 'يقبل المتجر هذا الكود في الطلبات الجديدة حسب شروطه.'}
            confirmLabel={d.active ? 'إيقاف الكود' : 'تشغيل الكود'}
            doneMessage={false}
            onCancel={() => setAsking(false)}
            onConfirm={() => {
              const on = !d.active;
              setAsking(false);
              void setDiscountsActive([d.id], on).then((error) => {
                if (error) return reportFailure(error);
                notify.success(on ? `تم تفعيل الكود ${d.code}` : `تم إيقاف الكود ${d.code}`);
              });
            }}
          />
        </td>
        <td className="py-3 px-2 text-center align-middle whitespace-nowrap">
          <div className="inline-flex items-center justify-center gap-1">
            <button
              type="button"
              onClick={onEdit}
              title="تعديل الكود"
              aria-label={`تعديل ${d.code}`}
              className="motion-micro p-1.5 rounded-icon bg-[var(--c-surface)] text-[var(--c-text)] border border-[var(--c-line-strong)] cursor-pointer shrink-0"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onDelete}
              title="حذف الكود"
              aria-label={`حذف ${d.code}`}
              className="motion-micro p-1.5 rounded-icon bg-[var(--c-surface)] text-rose-700 border border-rose-300 cursor-pointer shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </td>
      </tr>

      <AccordionRow open={expanded} colSpan={9} className="bg-[var(--c-surface-2)] [&>td]:shadow-[inset_-3px_0_0_var(--c-brand)]">
        {/* w-0 + min-w-full: the details never widen the table columns */}
        <div className="w-0 min-w-full">
          <AccordionFields
            fields={[
              { label: 'مرات الاستخدام', value: String(d.used) },
              { label: 'أقصى عدد استخدامات', value: d.maxUses !== undefined ? String(d.maxUses) : 'بلا حد' },
              { label: 'المتبقي', value: d.maxUses !== undefined ? String(Math.max(d.maxUses - d.used, 0)) : 'بلا حد' },
              { label: 'أقل قيمة للمنتجات', value: d.minSubtotal !== undefined ? formatMoney(d.minSubtotal) : 'بلا حد أدنى' },
              { label: 'المدة', value: periodLabel(d) },
            ]}
          />
        </div>
      </AccordionRow>
    </React.Fragment>
  );
};
