import { canEdit } from '@/lib/permissions';
import { countWords } from '@/lib/count-words';
import React from 'react';
import { ChevronDown, Eye, FolderTree, Pencil, Trash2 } from 'lucide-react';
import { cn } from 'cn';
import { SelectionCheckbox, selectedRowClass, AccordionRow, DetailsTable } from '@/components/data-table';
import { RecordNo } from '@/components/data-table/record-no';
import type { Category } from '@/lib/categories-store';
import { STOCK_TEXT_COLOR, productStock, stockStatusOf, type Product } from '@/lib/products-data';
import { priceLabel, statusOf } from './categories-list-config';
import { leavingProps } from '@/lib/collection';

/** The category (or product) image, or a folder icon when there is none. */
export const Thumb: React.FC<{ src?: string; alt: string }> = ({ src, alt }) =>
  src ? (
    <img src={src} alt={alt} className="w-9 h-9 rounded-icon object-cover border border-[var(--c-line)] mx-auto" />
  ) : (
    <div className="w-9 h-9 rounded-icon bg-[var(--c-brand-soft)] border border-[var(--c-line)] flex items-center justify-center mx-auto" aria-hidden="true">
      <FolderTree className="w-4 h-4 text-[var(--c-muted)]" />
    </div>
  );

type Props = {
  c: Category;
  /** The products in this category. */
  items: Product[];
  selected: boolean;
  onSelect: () => void;
  expanded: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onView: () => void;
  onDelete: () => void;
};

/** One category row and, when open, its products accordion. */
export const CategoryRow: React.FC<Props> = ({ c, items, selected, onSelect, expanded, onToggle, onEdit, onView, onDelete }) => (
  <React.Fragment>
    <tr
      {...leavingProps(c.id)}
      aria-selected={selected}
      className={cn(
        'motion-micro group cursor-default',
        selected ? selectedRowClass : expanded ? 'bg-[var(--c-brand-soft)] [&>td:first-child]:shadow-[inset_-3px_0_0_var(--c-brand)]' : '',
      )}
    >
      <td className="py-3 px-1 text-center align-middle">
        <SelectionCheckbox state={selected} onChange={onSelect} label={`تحديد ${c.name}`} />
      </td>
      <td className="py-2 px-1.5 align-middle">
        <Thumb src={c.image} alt={c.name} />
      </td>
      <td className="py-3 px-1.5 align-middle font-bold text-[var(--c-text)]">
        {c.name}
        <RecordNo number={c.number} />
      </td>
      <td className="py-3 px-1.5 align-middle font-mono text-[11px] text-[var(--c-text-2)] whitespace-nowrap" dir="ltr">
        /{c.slug}
      </td>
      <td className="py-3 px-1 align-middle whitespace-nowrap">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-controls={'cat-products-' + c.id}
          title="عرض منتجات الفئة"
          className="motion-micro inline-flex items-center gap-1 px-1.5 py-0.5 rounded-control cursor-pointer"
        >
          <span className="font-bold text-[var(--c-text)]">{countWords(items.length, 'product')}</span>
          <ChevronDown className={cn('w-3.5 h-3.5 text-[var(--c-text-2)] shrink-0 motion-micro', expanded && 'rotate-180 text-[var(--c-brand)]')} />
        </button>
      </td>
      <td className={cn('py-3 px-1.5 align-middle font-bold whitespace-nowrap', statusOf(c.status).color)}>{statusOf(c.status).label}</td>
      <td className="py-3 px-2 text-center align-middle whitespace-nowrap">
        <div className="inline-flex items-center justify-center gap-1">
          {canEdit('categories') && (
            <button
              type="button"
              onClick={onEdit}
              title="تعديل الفئة"
              aria-label={`تعديل ${c.name}`}
              className="motion-micro p-1.5 rounded-icon bg-[var(--c-surface)] text-[var(--c-text)] border border-[var(--c-line-strong)] cursor-pointer shrink-0"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onView}
            title="معاينة الفئة"
            aria-label={`معاينة ${c.name}`}
            className="motion-micro p-1.5 rounded-icon bg-[var(--c-surface)] text-[var(--c-text)] border border-[var(--c-line-strong)] cursor-pointer shrink-0"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          {canEdit('categories') && (
            <button
              type="button"
              onClick={onDelete}
              title="حذف الفئة"
              aria-label={`حذف ${c.name}`}
              className="motion-micro p-1.5 rounded-icon bg-[var(--c-surface)] text-rose-700 border border-rose-300 cursor-pointer shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </td>
    </tr>

    <AccordionRow open={expanded} colSpan={7} id={'cat-products-' + c.id} className="bg-[var(--c-surface-2)] [&>td]:shadow-[inset_-3px_0_0_var(--c-brand)]">
      {/* w-0 + min-w-full: the details never widen the table columns */}
      <div className="w-0 min-w-full">
        <div className="motion-enter w-full text-xs text-center">
          {items.length === 0 ? (
            <p className="py-2 text-[var(--c-muted)]">لا توجد منتجات في هذه الفئة.</p>
          ) : (
            <DetailsTable
              headers={['الصورة', 'المنتج', 'كود المنتج', 'سعر البيع', 'المخزون']}
              rows={items.map((p) => {
                const st = productStock(p);
                const ss = stockStatusOf(st);
                return [
                  <Thumb src={p.image} alt={p.name} />,
                  <span className="font-bold">{p.name}</span>,
                  <span className="font-mono text-[11px] text-[var(--c-text-2)] break-all">{p.code}</span>,
                  <span className="font-bold whitespace-nowrap">{priceLabel(p)}</span>,
                  <span className={cn('font-bold whitespace-nowrap', STOCK_TEXT_COLOR[ss])}>{ss === 'out_of_stock' ? 'نفد' : st}</span>,
                ];
              })}
            />
          )}
        </div>
      </div>
    </AccordionRow>
  </React.Fragment>
);
