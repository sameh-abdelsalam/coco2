import React from 'react';
import { ChevronDown, Eye, FolderTree, Pencil, Trash2 } from 'lucide-react';
import { cn } from 'cn';
import { SelectionCheckbox, selectedRowClass } from '@/components/data-table';
import { RecordNo } from '@/components/data-table/record-no';
import type { Category } from '@/lib/categories-store';
import { STOCK_TEXT_COLOR, productStock, stockStatusOf, type Product } from '@/lib/products-data';
import { priceLabel, statusOf } from './categories-list-config';

/** The category (or product) image, or a folder icon when there is none. */
export const Thumb: React.FC<{ src?: string; alt: string }> = ({ src, alt }) =>
  src ? (
    <img src={src} alt={alt} className="w-9 h-9 rounded-icon object-cover border border-[#E2E5EB] mx-auto" />
  ) : (
    <div className="w-9 h-9 rounded-icon bg-[#F1F5F9] border border-[#E2E5EB] flex items-center justify-center mx-auto" aria-hidden="true">
      <FolderTree className="w-4 h-4 text-[#94A3B8]" />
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
      aria-selected={selected}
      className={cn(
        'transition-colors group cursor-default',
        selected
          ? selectedRowClass
          : expanded
            ? 'bg-[#F1F5F9] [&>td:first-child]:shadow-[inset_-3px_0_0_#E60000]'
            : '',
      )}
    >
      <td className="py-3 px-1 text-center align-middle">
        <SelectionCheckbox state={selected} onChange={onSelect} label={`تحديد ${c.name}`} />
      </td>
      <td className="py-2 px-1.5 align-middle">
        <Thumb src={c.image} alt={c.name} />
      </td>
      <td className="py-3 px-1.5 align-middle font-bold text-[#1E2022]">{c.name}<RecordNo number={c.number} /></td>
      <td className="py-3 px-1.5 align-middle font-mono text-[11px] text-[#64748B] whitespace-nowrap" dir="ltr">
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
          <span className="font-bold text-[#1E2022]">{items.length} منتج</span>
          <ChevronDown className={cn('w-3.5 h-3.5 text-[#64748B] shrink-0 transition-transform duration-200', expanded && 'rotate-180 text-[#E60000]')} />
        </button>
      </td>
      <td className={cn('py-3 px-1.5 align-middle font-bold whitespace-nowrap', statusOf(c.status).color)}>{statusOf(c.status).label}</td>
      <td className="py-3 px-2 text-center align-middle whitespace-nowrap">
        <div className="inline-flex items-center justify-center gap-1">
          <button
            type="button"
            onClick={onEdit}
            title="تعديل الفئة"
            aria-label={`تعديل ${c.name}`}
            className="motion-micro p-1.5 rounded-icon bg-white text-[#1E2022] border border-[#E2E5EB] cursor-pointer shrink-0"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onView}
            title="معاينة الفئة"
            aria-label={`معاينة ${c.name}`}
            className="motion-micro p-1.5 rounded-icon bg-white text-[#1E2022] border border-[#E2E5EB] cursor-pointer shrink-0"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            title="حذف الفئة"
            aria-label={`حذف ${c.name}`}
            className="motion-micro p-1.5 rounded-icon bg-white text-rose-600 border border-rose-200 cursor-pointer shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </td>
    </tr>

    {expanded && (
      <tr id={'cat-products-' + c.id} className="bg-[#F8FAFC] [&>td]:shadow-[inset_-3px_0_0_#E60000]">
        <td colSpan={7} className="px-3 py-2.5">
          {/* w-0 + min-w-full: the details never widen the table columns */}
          <div className="w-0 min-w-full">
            <div className="motion-enter w-full text-xs text-center">
              {items.length === 0 ? (
                <p className="py-2 text-[#94A3B8]">لا توجد منتجات في هذه الفئة.</p>
              ) : (
                <>
                  <div className="grid grid-cols-[4rem_2fr_1.5fr_1fr_1fr] gap-x-4 text-[11px] text-[#64748B] pb-2 mb-1 border-b border-[#E60000]/30">
                    {['الصورة', 'المنتج', 'كود المنتج', 'سعر البيع', 'المخزون'].map((h) => (
                      <span key={h} className="whitespace-nowrap">{h}</span>
                    ))}
                  </div>
                  {items.map((p) => {
                    const st = productStock(p);
                    const ss = stockStatusOf(st);
                    return (
                      <div key={p.id} className="grid grid-cols-[4rem_2fr_1.5fr_1fr_1fr] gap-x-4 items-center py-1.5 border-b border-[#E60000]/15 last:border-b-0">
                        <Thumb src={p.image} alt={p.name} />
                        <span className="font-bold text-[#1E2022]">{p.name}</span>
                        <span className="font-mono text-[11px] text-[#64748B] break-all">{p.code}</span>
                        <span className="font-bold text-[#1E2022] whitespace-nowrap">{priceLabel(p)}</span>
                        <span className={cn('font-bold whitespace-nowrap', STOCK_TEXT_COLOR[ss])}>{ss === 'out_of_stock' ? 'نفد' : st}</span>
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          </div>
        </td>
      </tr>
    )}
  </React.Fragment>
);
