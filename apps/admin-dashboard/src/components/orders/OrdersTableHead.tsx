import { SelectionCheckbox, type HeaderCheckState } from '@/components/data-table';

/** Column headers with their horizontal padding (icon-only columns are tighter). */
const TABLE_HEADERS = [
  { label: 'رقم الطلب', pad: 'px-1.5' },
  { label: 'المصدر', pad: 'px-1' },
  { label: 'العميل', pad: 'px-1.5' },
  { label: 'نسبة الاستلام', pad: 'px-1.5' },
  { label: 'المنتجات', pad: 'px-1.5' },
  { label: 'الإجمالي', pad: 'px-1.5' },
  { label: 'حالة الدفع', pad: 'px-1.5' },
  { label: 'حالة التوصيل', pad: 'px-1.5' },
  { label: 'شركة الشحن', pad: 'px-1.5' },
  { label: 'إجراءات', pad: 'px-1' },
];
/** Columns of the table: the selection checkbox plus the headers above. */
export const COLUMN_COUNT = TABLE_HEADERS.length + 1;

/** Header row of the orders table: select-all for the page, then the column titles. */
export function OrdersTableHead({ state, onToggle }: { state: HeaderCheckState; onToggle: () => void }) {
  return (
    <thead>
      <tr className="bg-[var(--c-brand-soft)] border-b border-[var(--c-line-strong)] text-[var(--c-text)] text-xs font-bold">
        <th className="py-3 px-1 text-center">
          <SelectionCheckbox state={state} onChange={onToggle} label="تحديد كل طلبات هذه الصفحة" />
        </th>
        {TABLE_HEADERS.map((h) => (
          <th key={h.label} className={`py-3 ${h.pad} text-center font-bold leading-tight`}>
            {h.label}
          </th>
        ))}
      </tr>
    </thead>
  );
}
