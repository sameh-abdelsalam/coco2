import { canEdit } from '@/lib/permissions';
import { countWords } from '@/lib/count-words';
import React from 'react';
import { ChevronDown, Eye, Pencil, Trash2 } from 'lucide-react';
import { cn } from 'cn';
import { SelectionCheckbox, selectedRowClass, VariantTag, AccordionRow, DetailsTable } from '@/components/data-table';
import { STOCK_TEXT_COLOR, productStock, stockStatusOf, type Product } from '@/lib/products-data';
import { formatMoney as money } from '@/lib/money';
import { leavingProps } from '@/lib/collection';
import { PriceCell, ProductThumb } from './ProductCells';

type Props = {
  p: Product;
  selected: boolean;
  onSelect: () => void;
  expanded: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onView: () => void;
  onDelete: () => void;
};

/** One product row and, when open, its variants accordion. */
export const ProductRow: React.FC<Props> = ({ p, selected, onSelect, expanded, onToggle, onEdit, onView, onDelete }) => {
  const stock = productStock(p);
  const status = stockStatusOf(stock);
  return (
    <React.Fragment>
      <tr
        {...leavingProps(p.id)}
        aria-selected={selected}
        className={cn(
          'motion-micro group cursor-default',
          selected ? selectedRowClass : expanded ? 'bg-[var(--c-brand-soft)] [&>td:first-child]:shadow-[inset_-3px_0_0_var(--c-brand)]' : '',
        )}
      >
        <td className="py-3 px-1 text-center align-middle">
          <SelectionCheckbox state={selected} onChange={onSelect} label={`تحديد ${p.name}`} />
        </td>
        <td className="py-2 px-1.5 align-middle">
          <ProductThumb src={p.image} alt={p.name} />
        </td>
        <td className="py-3 px-1.5 align-middle font-bold text-[var(--c-text)]">
          {p.name}
          {p.status === 'draft' && (
            <span className="block text-[10px] text-amber-700" title="المسودة لا تظهر للعملاء في المتجر">
              مسودة، غير منشور
            </span>
          )}
        </td>
        <td className="py-3 px-1.5 align-middle font-mono text-[11px] text-[var(--c-text-2)] whitespace-nowrap">{p.code}</td>
        <td className="py-3 px-1.5 align-middle text-[var(--c-text)]">{p.category}</td>
        <td className="py-3 px-1.5 align-middle whitespace-nowrap">
          <PriceCell p={p} />
        </td>
        <td className={cn('py-3 px-1.5 align-middle font-bold whitespace-nowrap', STOCK_TEXT_COLOR[status])}>
          {status === 'out_of_stock' ? 'نفد المخزون' : countWords(stock, 'piece')}
        </td>
        <td className="py-3 px-1 align-middle whitespace-nowrap">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={expanded}
            aria-controls={'variants-' + p.id}
            title="عرض المتغيرات"
            className="motion-micro inline-flex items-center gap-1 px-1.5 py-0.5 rounded-control cursor-pointer"
          >
            <span className="font-bold text-[var(--c-text)]">{countWords(p.variants.length, 'variant')}</span>
            <ChevronDown className={cn('w-3.5 h-3.5 text-[var(--c-text-2)] shrink-0 motion-micro', expanded && 'rotate-180 text-[var(--c-brand)]')} />
          </button>
        </td>
        <td className="py-3 px-2 text-center align-middle whitespace-nowrap">
          <div className="inline-flex items-center justify-center gap-1">
            {canEdit('products') && (
              <button
                type="button"
                onClick={onEdit}
                title="تعديل المنتج"
                aria-label={`تعديل ${p.name}`}
                className="motion-micro p-1.5 rounded-icon bg-[var(--c-surface)] text-[var(--c-text)] border border-[var(--c-line-strong)] cursor-pointer shrink-0"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onView}
              title="معاينة المنتج"
              aria-label={`معاينة ${p.name}`}
              className="motion-micro p-1.5 rounded-icon bg-[var(--c-surface)] text-[var(--c-text)] border border-[var(--c-line-strong)] cursor-pointer shrink-0"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
            {canEdit('products') && (
              <button
                type="button"
                onClick={onDelete}
                title="حذف المنتج"
                aria-label={`حذف ${p.name}`}
                className="motion-micro p-1.5 rounded-icon bg-[var(--c-surface)] text-rose-700 border border-rose-300 cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </td>
      </tr>

      <AccordionRow open={expanded} colSpan={9} id={'variants-' + p.id} className="bg-[var(--c-surface-2)] [&>td]:shadow-[inset_-3px_0_0_var(--c-brand)]">
        {/* w-0 + min-w-full: the details never widen the table columns */}
        <div className="w-0 min-w-full">
          <DetailsTable
            headers={['الصورة', 'المتغير', 'الكود (SKU)', 'سعر البيع', 'سعر الشراء', 'المخزون']}
            rows={p.variants.map((x) => {
              const vs = stockStatusOf(x.stock);
              return [
                <ProductThumb src={x.image ?? p.image} alt={x.name} />,
                <VariantTag name={x.name} />,
                <span className="font-mono text-[11px] text-[var(--c-text-2)] break-all">{x.sku}</span>,
                <span className="font-bold whitespace-nowrap">{money(x.price)}</span>,
                <span className="font-bold text-[var(--c-text-2)] whitespace-nowrap">{x.costPrice !== undefined ? money(x.costPrice) : 'غير مسجل'}</span>,
                <span className={cn('font-bold whitespace-nowrap', STOCK_TEXT_COLOR[vs])}>{vs === 'out_of_stock' ? 'نفد' : x.stock}</span>,
              ];
            })}
          />
        </div>
      </AccordionRow>
    </React.Fragment>
  );
};
