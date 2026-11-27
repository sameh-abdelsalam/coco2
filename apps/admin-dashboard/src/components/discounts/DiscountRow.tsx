import React from 'react';
import { Check, ChevronDown, Copy, Pencil, Trash2 } from 'lucide-react';
import { cn } from 'cn';
import { AccordionFields, SelectionCheckbox, selectedRowClass } from '@/components/data-table';
import { RecordNo } from '@/components/data-table/record-no';
import { Switch } from '@/components/ui/switch';
import { discountValueLabel, setDiscountsActive, type Discount } from '@/lib/discounts-store';
import { reportFailure } from '@/lib/api/records';
import { notify } from '@/lib/notify';
import { periodLabel, stateOf, typeLabel } from './discounts-list-config';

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
  return (
    <React.Fragment>
      <tr
        aria-selected={selected}
        className={cn(
          'transition-colors group cursor-default',
          selected
            ? selectedRowClass
            : expanded
              ? 'bg-[#E5F5EB] [&>td:first-child]:shadow-[inset_-3px_0_0_#00A844]'
              : '',
        )}
      >
        <td className="py-3 px-1 text-center align-middle">
          <SelectionCheckbox state={selected} onChange={onSelect} label={`تحديد ${d.code}`} />
        </td>
        <td className="py-3 px-1.5 align-middle whitespace-nowrap">
          <span className="inline-flex items-center gap-1">
            <span className="font-bold font-mono text-[#17212F]" dir="ltr">{d.code}</span>
            <RecordNo number={d.number} />
            <button
              type="button"
              onClick={onCopy}
              title="نسخ الكود"
              aria-label={`نسخ الكود ${d.code}`}
              className="motion-micro w-6 h-6 rounded-icon text-[#526174] flex items-center justify-center cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#00A844]" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </span>
        </td>
        <td className="py-3 px-1.5 align-middle text-[#17212F]">{typeLabel(d.type)}</td>
        <td className="py-3 px-1.5 align-middle font-bold text-[#007E33] whitespace-nowrap">{discountValueLabel(d)}</td>
        <td className="py-3 px-1 align-middle whitespace-nowrap">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={expanded}
            title="عرض تفاصيل الكود"
            className="motion-micro inline-flex items-center gap-1 px-1.5 py-0.5 rounded-control cursor-pointer"
          >
            <span className="font-bold text-[#17212F]">
              {d.used} {d.maxUses !== undefined ? `من ${d.maxUses}` : 'مرة'}
            </span>
            <ChevronDown className={cn('w-3.5 h-3.5 text-[#526174] shrink-0 transition-transform duration-200', expanded && 'rotate-180 text-[#00A844]')} />
          </button>
        </td>
        <td className="py-3 px-1.5 align-middle text-[#526174]">{periodLabel(d)}</td>
        <td className={cn('py-3 px-1.5 align-middle font-bold whitespace-nowrap', st.color)}>{st.label}</td>
        <td className="py-3 px-1.5 align-middle">
          <div className="inline-flex">
            <Switch
              checked={d.active}
              onChange={(on) => {
                void setDiscountsActive([d.id], on).then((error) => {
                  if (error) return reportFailure(error);
                  notify.success(on ? `تم تفعيل الكود ${d.code}` : `تم إيقاف الكود ${d.code}`);
                });
              }}
              label={d.active ? `إيقاف ${d.code}` : `تشغيل ${d.code}`}
              className="[&>span:first-child]:sr-only"
            />
          </div>
        </td>
        <td className="py-3 px-2 text-center align-middle whitespace-nowrap">
          <div className="inline-flex items-center justify-center gap-1">
            <button
              type="button"
              onClick={onEdit}
              title="تعديل الكود"
              aria-label={`تعديل ${d.code}`}
              className="motion-micro p-1.5 rounded-icon bg-white text-[#17212F] border border-[#C5CED9] cursor-pointer shrink-0"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onDelete}
              title="حذف الكود"
              aria-label={`حذف ${d.code}`}
              className="motion-micro p-1.5 rounded-icon bg-white text-rose-600 border border-rose-200 cursor-pointer shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </td>
      </tr>

      {expanded && (
        <tr className="bg-[#F3FAF6] [&>td]:shadow-[inset_-3px_0_0_#00A844]">
          <td colSpan={9} className="px-3 py-2.5">
            {/* w-0 + min-w-full: the details never widen the table columns */}
            <div className="w-0 min-w-full">
              <AccordionFields
                fields={[
                  { label: 'مرات الاستخدام', value: String(d.used) },
                  { label: 'أقصى عدد استخدامات', value: d.maxUses !== undefined ? String(d.maxUses) : 'بلا حد' },
                  { label: 'المتبقي', value: d.maxUses !== undefined ? String(Math.max(d.maxUses - d.used, 0)) : 'بلا حد' },
                  { label: 'أقل قيمة للمنتجات', value: d.minSubtotal !== undefined ? `${d.minSubtotal.toLocaleString('en-US')} ج.م` : 'بلا حد أدنى' },
                  { label: 'المدة', value: periodLabel(d) },
                ]}
              />
            </div>
          </td>
        </tr>
      )}
    </React.Fragment>
  );
};
